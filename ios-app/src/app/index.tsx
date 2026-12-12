import { Redirect } from 'expo-router';

import { useSitzung } from '@/data/sitzung';

export default function Start() {
  const { sitzung } = useSitzung();
  return <Redirect href={sitzung ? '/karte' : '/login'} />;
}
