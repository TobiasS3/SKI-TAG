import { Stack } from 'expo-router';

import { stapelOptionen } from '@/ui/stapel';

export default function Stapel() {
  return <Stack screenOptions={stapelOptionen} />;
}
