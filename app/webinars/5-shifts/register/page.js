import { redirect } from 'next/navigation';

export default function RegistrationRedirect() {
  redirect('/webinars?webinar=5-shifts');
}
