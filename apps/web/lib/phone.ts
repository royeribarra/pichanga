/** "+51987654321" -> "+51 987 654 321". Otros países se muestran tal cual. */
export function formatPhone(e164: string): string {
  const m = /^\+51(9\d{2})(\d{3})(\d{3})$/.exec(e164);
  return m ? `+51 ${m[1]} ${m[2]} ${m[3]}` : e164;
}

/** Enlace de WhatsApp: wa.me pide el número solo con dígitos. */
export const whatsappLink = (e164: string) => `https://wa.me/${e164.replace(/\D/g, '')}`;

export const telLink = (e164: string) => `tel:${e164}`;
