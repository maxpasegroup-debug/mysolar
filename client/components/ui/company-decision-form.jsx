import {useState} from 'react';
import {Button, Form, Select, SelectItem, Textarea} from '@heroui/react';

const reasonRequired = new Set(['reject','request_changes','suspend','reject_marketplace','return_marketplace','unpublish']);
const decisionNotes = {
  approve: 'Activation gives the company workspace access. Marketplace approval and publication are separate decisions.',
  approve_marketplace: 'Listing approval records the platform decision. It does not independently verify the business or publish its storefront.',
  reject: 'The application returns to onboarding. The owner can make corrections and resubmit.',
  request_changes: 'The owner can update the application and submit it for another review.',
  return_marketplace: 'The listing moves to Withdrawn so the owner can correct and resubmit it.'
};

export function CompanyDecisionForm({actions,companyId,revision}) {
  const [decision,setDecision] = useState('');
  const needsReason = reasonRequired.has(decision);
  return <Form id="org-review" className="org-form review-decision-form" validationBehavior="native">
    <input type="hidden" name="companyId" value={companyId}/>
    <input type="hidden" name="revision" value={revision}/>
    <Select name="action" label="Decision" labelPlacement="outside" placeholder="Choose a decision"
      isRequired selectedKeys={decision ? [decision] : []} onChange={event=>setDecision(event.target.value)}
      classNames={{trigger:'review-decision-input'}}>
      {actions.map(([key,label])=><SelectItem key={key}>{label}</SelectItem>)}
    </Select>
    {decisionNotes[decision] && <p className="review-decision-note" role="status">{decisionNotes[decision]}</p>}
    <Textarea name="reason" label={needsReason ? 'Reason' : 'Reason (optional)'} labelPlacement="outside"
      placeholder="Add a note for the review history" minRows={3} maxLength={500}
      isRequired={needsReason} minLength={needsReason ? 10 : undefined}
      description={needsReason ? 'Enter at least 10 characters.' : undefined}
      classNames={{inputWrapper:'review-decision-input'}}/>
    <p className="fine-print">The review history records who made the decision, when it was made, and how the status changed.</p>
    <p className="org-feedback account-feedback" role="status" aria-live="polite"/>
    <Button type="submit" radius="full" className="review-save" isDisabled={!decision}>Save decision</Button>
  </Form>;
}
