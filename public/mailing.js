import { normalizePhone, validConsentDate } from './contact-import.js';

export const contactLimit = 100;
export const mailingLimit = 30;

export function planImport(contacts, rows, tag, createId) {
  const byPhone = new Map();
  for (const contact of contacts) {
    const phone = normalizePhone(contact.b);
    if (phone && !byPhone.has(phone)) byPhone.set(phone, contact);
  }
  const added = [], contactIds = [];
  let existing = 0;
  for (const { name, phone, date } of rows) {
    let contact = byPhone.get(phone);
    if (!contact) {
      contact = { id: createId(), a: name, b: phone, tag, optOut: false, consentDate: date };
      added.push(contact);
      byPhone.set(phone, contact);
    } else {
      existing++;
    }
    contactIds.push(contact.id);
  }
  return { added, contactIds, existing };
}

export function segmentContacts(contacts, mailing, tag, threads, isOptedOut) {
  const members = mailing ? new Set(mailing.contactIds) : null;
  const byId = new Map(threads.map(thread => [String(thread.id), thread]));
  const blockedPhones = new Set();
  for (const contact of contacts) {
    if (contact.optOut || isOptedOut(contact.id) || isOptedOut('mailing:' + contact.id) ||
        byId.get('mailing:' + contact.id)?.optOut) blockedPhones.add(normalizePhone(contact.b));
  }
  const seen = new Set();
  const today = new Date().toISOString().slice(0, 10);
  return contacts.filter(contact => {
    const phone = normalizePhone(contact.b);
    if ((members && !members.has(contact.id)) || (tag && contact.tag !== tag) ||
        !phone || blockedPhones.has(phone) || seen.has(phone) || !validConsentDate(contact.consentDate, today)) return false;
    seen.add(phone);
    return true;
  });
}
