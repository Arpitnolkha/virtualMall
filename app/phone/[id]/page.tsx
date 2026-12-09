import PhoneRoom from '@/components/phone/PhoneRoom';
export default async function Page({params}: {params:Promise<{id:string}>}) {
  const {id} = await params;
  return <PhoneRoom id={id}/>;
}
