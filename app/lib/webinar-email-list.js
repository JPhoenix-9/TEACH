export async function updateWebinarEmailList(supabase, action) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;

  return fetch('/api/webinars/email-list', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + data.session.access_token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action }),
    keepalive: true,
  });
}
