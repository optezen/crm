import { redirect } from 'next/navigation';
import { loginPath } from '../../lib/auth/email';

export default async function Signup({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  redirect(loginPath('signup', (await searchParams).next));
}
