'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {Button, Input, Select, SelectItem, Spinner, Textarea} from '@heroui/react';
import {ArrowUp, BookOpen, ChevronDown, FileSpreadsheet, FileText, LibraryBig,
  Search, Trash2, Upload, X} from 'lucide-react';
import {ui} from './vceo-copy.js';

const base='/companies/current/sia/documents';
const categories={manual:'Technical manual',datasheet:'Product datasheet',installation:'Installation document',
  standard:'Engineering standard',other:'Other'};
const accept='.pdf,.docx,.xlsx,.csv,.txt';
const fieldStyles={inputWrapper:'vc-doc-field',input:'!outline-none focus-visible:!outline-none'};
const size=bytes=>bytes<1048576 ? Math.ceil(bytes/1024)+' KB' : +(bytes/1048576).toFixed(1)+' MB';
const date=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric'});
const small={size:'sm',variant:'flat',className:'vc-link'};

function readFile(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(new Error('Couldn’t read this file. Choose it again.'));
    reader.readAsDataURL(file);
  });
}

const resultStatus={
  no_match:'No matching passage',
  unverified:'No answer could be verified against these sources.',
  busy:'The assistant is busy. Try again shortly.',
  unavailable:'Answers are temporarily unavailable. Try again later.'
};

function Answer({result}) {
  const id=useId();
  const [expanded,expand]=useState(null);
  const {answer,sources,mode,question}=result;
  const generated=mode==='generated' && typeof answer==='string' && answer.length>0;
  function reveal(sourceId) {
    expand(sourceId);
    requestAnimationFrame(()=>{
      const source=document.getElementById(id+'-'+sourceId);
      source?.focus({preventScroll:true});
      source?.scrollIntoView({block:'nearest'});
    });
  }
  return <article className="vc-doc-answer" aria-label={generated?'Document answer':'Document search results'}>
    <h3 dir="auto">{question}</h3>
    <small role="status">{generated?'Answer with sources':resultStatus[mode]??resultStatus.unavailable}</small>
    {generated && <p dir="auto">{answer.split(/(\[\d+\])/g).map((part,index)=>{
      const source=sources.find(item=>'['+item.id+']'===part);
      return source?<Button isIconOnly size="sm" className="vc-doc-cite" key={index}
        title={source.name+' · '+source.location} aria-label={'Show source '+source.id} onPress={()=>reveal(source.id)}>{source.id}</Button>:part;
    })}</p>}
    {sources.length>0 && <>
      <h3>{generated?'Sources':'Matching passages'}</h3>
      {sources.map(source=>{
        const open=expanded===source.id;
        const target=id+'-'+source.id;
        return <div key={source.id} className="vc-doc-source">
          <Button id={target} variant="light" aria-expanded={open} aria-controls={target+'-text'}
            onPress={()=>expand(open?null:source.id)}>
            <span className="vc-doc-number">{source.id}</span>
            <span><bdi>{source.name}</bdi><small dir="auto">{source.location}</small></span>
            <ChevronDown size={17} aria-hidden="true"/>
          </Button>
          <blockquote dir="auto" hidden={!open} id={target+'-text'}>{source.text}</blockquote>
        </div>;
      })}
      <small>Check the current manual or standard before relying on technical guidance.</small>
    </>}
  </article>;
}

export function DocumentLibrary({account}) {
  const company=account.activeCompany.id;
  const owner=account.user.id;
  const picker=useRef(null),field=useRef(null),request=useRef(null);
  const [library,setLibrary]=useState(null);
  const [pending,setPending]=useState('list');
  const [error,setError]=useState(null);
  const [notice,setNotice]=useState('');
  const [file,setFile]=useState(null);
  const [category,setCategory]=useState('other');
  const [dragging,setDragging]=useState(false);
  const [confirm,setConfirm]=useState(null);
  const [filter,setFilter]=useState('');
  const [selected,setSelected]=useState(null);
  const [question,setQuestion]=useState('');
  const [result,setResult]=useState(null);
  const documents=library?.documents??[];
  const active=documents.find(item=>item.id===selected);
  const busy=Boolean(pending);
  const full=library && documents.length>=library.maxDocuments;
  const scoped=()=>account.activeCompany?.id===company && account.user?.id===owner;
  function clear() { setError(null);setNotice('');setConfirm(null); }

  async function run(action,work) {
    if(request.current || !scoped())return;
    const controller=new AbortController();
    request.current=controller;
    const valid=()=>!controller.signal.aborted && scoped();
    clear();
    setPending(action);
    try {
      const commit=await work(controller.signal,valid);
      if(valid())commit();
    } catch(e) {
      if(valid())setError({action,message:e.message});
    } finally {
      if(valid()){request.current=null;setPending('');}
    }
  }
  function load() {
    return run('list',async signal=>{
      const data=await account.api(base,'GET',undefined,{signal});
      return ()=>setLibrary(data);
    });
  }
  useEffect(()=>{
    load();
    return ()=>{request.current?.abort();request.current=null;};
  },[company,owner]);

  function choose(files) {
    if(!files.length||busy||full)return;
    clear();
    const first=files[0];
    let message;
    if(files.length!==1)message='Choose one file at a time.';
    else if(!/\.(pdf|docx|xlsx|csv|txt)$/i.test(first.name))message='Choose a PDF, DOCX, XLSX, CSV or TXT file.';
    else if(!first.size)message='This file is empty.';
    else if(first.size>library.maxBytes)message='Choose a file up to '+size(library.maxBytes)+'.';
    if(message){setFile(null);setError({action:'upload',message});return;}
    setCategory('other');
    setFile(first);
  }
  function upload() {
    run('upload',async(signal,valid)=>{
      const content=await readFile(file);
      if(!valid())return;
      const {document:item,duplicate}=await account.api(base,'POST',{name:file.name,category,content},{signal,timeout:120000});
      return ()=>{
        setLibrary({...library,documents:[item,...documents.filter(row=>row.id!==item.id)]});
        setFilter('');setSelected(item.id);setFile(null);setResult(null);
        setNotice(duplicate?'Already in your library.':'Ready for questions.');
      };
    });
  }
  function remove(item) {
    run('delete',async signal=>{
      await account.api(base+'/'+item.id,'DELETE',{},{signal});
      return ()=>{
        setLibrary({...library,documents:documents.filter(row=>row.id!==item.id)});
        setResult(null);setFilter('');
        if(item.id===selected)setSelected(null);
        setNotice('Document removed.');
      };
    });
  }
  function ask() {
    const text=question.trim();
    if(text.length<3 || !documents.length || busy)return;
    setResult(null);
    run('ask',async signal=>{
      const reply=await account.api(base+'/ask','POST',{question:text,...(active && {documentId:active.id})},{signal,timeout:50000});
      return ()=>setResult({question:text,...reply});
    });
  }
  function focusDocument(value) {
    setSelected(value);setResult(null);clear();
    field.current?.focus();
  }
  if(!library)return <section className="vc-panel vc-docs">
    {error?<><p role="alert">{error.message}</p><Button {...small} onPress={load}>{ui('Try again')}</Button></>:
      <Spinner size="sm" color="current" label="Loading documents…"/>}
  </section>;
  const matches=documents.filter(item=>(item.name+' '+categories[item.category]).toLowerCase().includes(filter.trim().toLowerCase()));
  return <div className="vc-docs">
    <section className="vc-panel vc-doc-library" aria-label={ui('Document library')}>
      <div className="vc-doc-row">
        <LibraryBig size={20} aria-hidden="true"/><h2>Files</h2>
        <small>{documents.length} / {library.maxDocuments}</small>
      </div>
      <Input ref={picker} type="file" tabIndex={-1} aria-label="Choose a document" accept={accept}
        classNames={{base:'vc-doc-picker'}} onChange={event=>{choose(event.target.files);event.target.value='';}}/>
      {file?<div className="vc-doc-upload">
        <div className="vc-doc-row"><FileText size={18}/><bdi>{file.name}</bdi>
          <Button isIconOnly {...small} isDisabled={busy} aria-label="Cancel upload" onPress={()=>{setFile(null);clear();}}><X size={16}/></Button>
        </div>
        <Select label="Document type" selectedKeys={[category]} disallowEmptySelection isDisabled={busy}
          classNames={{trigger:'vc-doc-field'}} onSelectionChange={keys=>setCategory([...keys][0])}>
          {Object.entries(categories).map(([key,label])=><SelectItem key={key}>{label}</SelectItem>)}
        </Select>
        <div className="vc-doc-row"><small>{size(file.size)}</small>
          <Button size="sm" className="vc-primary" isDisabled={busy} isLoading={pending==='upload'} onPress={upload}>
            {pending==='upload'?'Reading document…':'Upload'}
          </Button>
        </div>
      </div>:full?<p>Remove a file to make room for another.</p>:
      <div className="vc-doc-drop" data-dragging={dragging}
        onDragOver={event=>{event.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)}
        onDrop={event=>{event.preventDefault();setDragging(false);choose(event.dataTransfer.files);}}>
        <Button className="vc-primary" isDisabled={busy} onPress={()=>picker.current?.click()}><Upload size={16}/>Choose file</Button>
        <small>Drop a PDF, DOCX, XLSX, CSV or TXT file here. Up to {size(library.maxBytes)}.</small>
      </div>}
      {error && error.action!=='ask' && <p role="alert">{error.message}</p>}
      {notice && <small role="status">{notice}</small>}
      {documents.length>5 && <Input isClearable type="search" size="sm" aria-label="Search documents"
        placeholder="Search files or types" value={filter} onValueChange={value=>{setFilter(value);setConfirm(null);}}
        startContent={<Search size={16}/>} classNames={fieldStyles}/>}
      {!matches.length && documents.length>0 && <p>No files match this search.</p>}
      <div className="vc-doc-list vc-scroll">
        {matches.map(item=>{
          const Icon=/\.(csv|xlsx)$/i.test(item.name)?FileSpreadsheet:FileText;
          return <div key={item.id} className="vc-doc-item" data-selected={item.id===selected}>
            <div className="vc-doc-row">
              <Button className="vc-doc-select" variant="light" aria-pressed={item.id===selected} isDisabled={busy}
                onPress={()=>focusDocument(item.id===selected?null:item.id)}>
                <Icon size={19} aria-hidden="true"/>
                <span><bdi>{item.name}</bdi><small>{categories[item.category]} · {size(item.bytes)}</small>
                  <small>{date.format(new Date(item.createdAt))} · {item.passages} {item.passages===1?'passage':'passages'}</small>
                </span>
              </Button>
              <Button className="vc-doc-remove" isIconOnly size="sm" variant="light" aria-label={'Remove '+item.name}
                isDisabled={busy} onPress={()=>setConfirm(item.id)}><Trash2 size={15}/></Button>
            </div>
            {item.id===confirm && <div className="vc-doc-confirm"><p>Delete this document and its searchable text?</p>
              <div className="vc-doc-row">
                <Button {...small} onPress={()=>setConfirm(null)}>{ui('Cancel')}</Button>
                <Button size="sm" className="vc-primary" onPress={()=>remove(item)}>{ui('Delete')}</Button>
              </div>
            </div>}
          </div>;
        })}
      </div>
    </section>
    <section className="vc-panel vc-doc-question" aria-label="Ask your documents">
      <div className="vc-doc-row"><BookOpen size={21} aria-hidden="true"/><h2>Ask your documents</h2></div>
      {documents.length ? <>
        <div className="vc-doc-row">
          {active?<Button {...small} isDisabled={busy} aria-label="Search all documents" onPress={()=>focusDocument(null)}>
            <bdi>{active.name}</bdi><X size={14}/></Button>:<small>Searching all files. Choose one to narrow the search.</small>}
        </div>
        <Textarea ref={field} minRows={3} maxRows={6} maxLength={600} aria-label="Document question"
          placeholder="What warranty period does the datasheet specify?" value={question}
          onValueChange={setQuestion} classNames={fieldStyles} isReadOnly={pending==='ask'}
          onKeyDown={event=>{
            if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();ask();}
          }}/>
        <div className="vc-doc-row"><small>{question.length} / 600</small>
          <Button className="vc-primary" isLoading={pending==='ask'} isDisabled={busy||question.trim().length<3} onPress={ask}>
            {pending==='ask'?'Searching…':<><ArrowUp size={16}/>Ask</>}
          </Button>
        </div>
        {error?.action==='ask' && <p role="alert">{error.message}</p>}
        {result && <Answer result={result}/>}
      </>:<div className="vc-doc-empty">
        <span><FileText size={27} aria-hidden="true"/></span>
        <h3>Start with a document</h3>
        <p>Add a technical manual, product datasheet, installation document or engineering standard. Ask a question to see the answer alongside its sources.</p>
      </div>}
    </section>
  </div>;
}
