// app/page.js — la portada del portal es el Inicio del club.
import { redirect } from 'next/navigation';

export default function Home() {
  redirect('/dashboard');
}
