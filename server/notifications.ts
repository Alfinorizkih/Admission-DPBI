import { db } from './db';
import { dispatchEmailNotification } from './satuAdapter';

export async function triggerParticipantNotification(params: {
  userId: number;
  registrationId: number;
  email: string;
  templateKey: string;
  variables: Record<string, string>;
  sendEmail?: boolean;
}) {
  const tpl = db
    .prepare('SELECT title, body_template, email_enabled, in_app_enabled FROM notification_templates WHERE template_key = ?')
    .get(params.templateKey) as
    | { title: string; body_template: string; email_enabled: number; in_app_enabled: number }
    | undefined;

  let title = tpl?.title || 'Pembaruan Status DPBI';
  let body = tpl?.body_template || 'Terdapat pembaruan pada proses pendaftaran Anda.';

  for (const [k, v] of Object.entries(params.variables)) {
    title = title.replaceAll(`{{${k}}}`, v);
    body = body.replaceAll(`{{${k}}}`, v);
  }

  if (!tpl || tpl.in_app_enabled) {
    db.prepare(`
      INSERT INTO notifications (user_id, registration_id, channel, template_key, title, message, status)
      VALUES (?, ?, 'in_app', ?, ?, ?, 'delivered_in_app')
    `).run(params.userId, params.registrationId, params.templateKey, title, body);
  }

  if (params.sendEmail !== false && (!tpl || tpl.email_enabled)) {
    const res = await dispatchEmailNotification({
      to: params.email,
      subject: `[DPBI] ${title}`,
      bodyText: body,
      templateKey: params.templateKey,
    });
    db.prepare(`
      INSERT INTO notifications (user_id, registration_id, channel, template_key, title, message, status, error_detail)
      VALUES (?, ?, 'email', ?, ?, ?, ?, ?)
    `).run(
      params.userId,
      params.registrationId,
      params.templateKey,
      title,
      body,
      res.status,
      res.errorDetail || null
    );
  }
}
