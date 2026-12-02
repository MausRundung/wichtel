function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function headerSafe(value: string, max = 120): string {
  return value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="de">
  <body style="margin:0;background:#f5f5f4;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#1c1917;">
    <div style="max-width:480px;margin:32px auto;background:#ffffff;border-radius:16px;padding:32px;">
      <p style="margin:0 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#78716c;">Wichteln</p>
      <h1 style="margin:0 0 20px;font-size:22px;">${escapeHtml(title)}</h1>
      ${body}
      <p style="margin:28px 0 0;font-size:12px;color:#a8a29e;">Du bekommst diese Mail, weil du bei Wichteln dabei bist.</p>
    </div>
  </body>
</html>`;
}

function button(label: string, url: string): string {
  return `<p style="margin:20px 0;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;">${escapeHtml(label)}</a></p>`;
}

export type TemplateName =
  | 'LOGIN_CODE'
  | 'GROUP_INVITE'
  | 'DRAW_DONE'
  | 'DRAW_RESET'
  | 'WISHLIST_FILLED'
  | 'NUDGE';

export function loginCodeMail(code: string) {
  const safeCode = code.replace(/\D/g, '').slice(0, 6);
  return {
    subject: `Dein Wichteln-Code: ${safeCode}`,
    text: `Dein Anmeldecode lautet ${safeCode}. Er gilt 10 Minuten.`,
    html: layout(
      'Dein Anmeldecode',
      `<p style="margin:0;font-size:32px;font-weight:700;letter-spacing:.2em;">${safeCode}</p>
       <p style="margin:16px 0 0;color:#57534e;">Der Code gilt 10 Minuten und nur einmal.</p>`,
    ),
  };
}

export function inviteMail(groupName: string, url: string) {
  const name = headerSafe(groupName);
  return {
    subject: `Einladung zu „${name}“`,
    text: `Du bist zu „${name}“ eingeladen. Dein persönlicher Link: ${url}`,
    html: layout(
      `Einladung zu „${name}“`,
      `<p style="margin:0;color:#57534e;">Du bist dabei. Dein persönlicher Link gehört nur dir.</p>
       ${button('Gruppe öffnen', url)}`,
    ),
  };
}

export function drawDoneMail(groupName: string, url: string) {
  const name = headerSafe(groupName);
  return {
    subject: `Ausgelost: ${name}`,
    text: `Die Auslosung für „${name}“ ist da. Deine Person wartet: ${url}`,
    html: layout(
      `Ausgelost: ${name}`,
      `<p style="margin:0;color:#57534e;">Die Auslosung ist durch. In der Gruppe siehst du, wen du wichtelst.</p>
       ${button('Zur Gruppe', url)}`,
    ),
  };
}

export function wishlistFilledMail(groupName: string, url: string) {
  const name = headerSafe(groupName);
  return {
    subject: `Wunschliste gefüllt: ${name}`,
    text: `Gute Nachricht: Deine Wichtelperson hat ihre Wunschliste gefüllt. ${url}`,
    html: layout(
      `Wunschliste gefüllt: ${name}`,
      `<p style="margin:0;color:#57534e;">Deine Wichtelperson hat ihre Wünsche eingetragen.</p>
       ${button('Wünsche ansehen', url)}`,
    ),
  };
}

export function nudgeMail(groupName: string, url: string) {
  const name = headerSafe(groupName);
  return {
    subject: `Erinnerung: ${name}`,
    text: `Jemand aus „${name}“ wartet auf deine Wünsche. ${url}`,
    html: layout(
      `Erinnerung: ${name}`,
      `<p style="margin:0;color:#57534e;">Jemand aus deiner Gruppe wartet auf deine Wünsche.</p>
       ${button('Wünsche eintragen', url)}`,
    ),
  };
}

export function drawResetMail(groupName: string, url: string) {
  const name = headerSafe(groupName);
  return {
    subject: `Auslosung zurückgesetzt: ${name}`,
    text: `Die Auslosung für „${name}“ wurde zurückgesetzt. Deine bisherige Zuweisung gilt nicht mehr: ${url}`,
    html: layout(
      `Auslosung zurückgesetzt: ${name}`,
      `<p style="margin:0;color:#57534e;">Die bisherige Zuweisung gilt nicht mehr.</p>
       ${button('Zur Gruppe', url)}`,
    ),
  };
}
