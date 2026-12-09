import { Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
export interface GoogleIdentity {
  /** Identificador estable de la cuenta de Google (claim `sub`). El email puede cambiar; este no. */
  sub: string;
  email: string;
  name: string | null;
}
/**
 * Verifica el ID token que entrega el botón de Google (Google Identity Services): firma con las claves públicas de
 * Google, emisor, vencimiento y que el destinatario (`aud`) sea nuestro GOOGLE_CLIENT_ID. Solo acepta emails
 * verificados por Google, porque con ese email se vinculan cuentas existentes.
 */
@Injectable()
export class GoogleIdTokenVerifier {
  private readonly logger = new Logger(GoogleIdTokenVerifier.name);
  private readonly clientId = process.env.GOOGLE_CLIENT_ID || null;
  private readonly client = new OAuth2Client();
  constructor() {
    if (!this.clientId) this.logger.warn('GOOGLE_CLIENT_ID no definido: el inicio de sesión con Google está desactivado');
  }
  get enabled() {
    return !!this.clientId;
  }
  async verify(credential: string): Promise<GoogleIdentity> {
    if (!this.clientId) throw new ServiceUnavailableException('El inicio de sesión con Google no está disponible');
    let payload;
    try {
      const ticket = await this.client.verifyIdToken({ idToken: credential, audience: this.clientId });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('No se pudo validar tu cuenta de Google. Vuelve a intentarlo');
    }
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new UnauthorizedException('Tu cuenta de Google no tiene un correo verificado');
    }
    return { sub: payload.sub, email: payload.email.toLowerCase(), name: payload.name?.trim() || null };
  }
}
