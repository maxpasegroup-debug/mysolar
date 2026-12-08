export { default } from '../../page';

export async function generateMetadata({params,searchParams}) {
  const {slug}=await params;
  if (slug.length!==1 || slug[0]!=='recover') return {};
  const query=await searchParams;
  return {title:query.method==='pin'?'Reset your PIN':'Account recovery'};
}
