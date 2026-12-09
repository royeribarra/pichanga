import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as webpush from 'web-push';
import { PushSubscription } from '../domain/entities';
export interface PushMessage {
  title: string;
  body: string;
  /** Ruta dentro de la web que se abre al tocar la notificación. Debe empezar con "/". */
  url: string;
}
/**
 * Envío de notificaciones push (Web Push con claves VAPID). Si no hay claves configuradas queda desactivado
 * y todas las llamadas son un no-op: ninguna regla de negocio depende de que la notificación llegue.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  readonly publicKey = process.env.VAPID_PUBLIC_KEY || null;
  readonly enabled: boolean;
  constructor(@InjectRepository(PushSubscription) private subs: Repository<PushSubscription>) {
    const priv = process.env.VAPID_PRIVATE_KEY;
    this.enabled = !!(this.publicKey && priv);
    if (this.enabled) {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@pichanga.invalid', this.publicKey!, priv!);
    } else {
      this.logger.warn('VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY no definidas: notificaciones push desactivadas');
    }
  }
  async subscribe(userId: string, s: { endpoint: string; p256dh: string; auth: string }) {
    // El endpoint es único por dispositivo: si otra cuenta lo usaba (se cerró sesión y entró otra), pasa a esta.
    await this.subs.upsert({ userId, ...s }, ['endpoint']);
  }
  async unsubscribe(userId: string, endpoint: string) {
    await this.subs.delete({ userId, endpoint });
  }
  async count(userId: string) {
    return this.subs.count({ where: { userId } });
  }
  /**
   * Avisa a un usuario en todos sus dispositivos. No lanza ni espera: se llama sin `await` desde los flujos de
   * negocio. Las suscripciones caducadas (404/410) se eliminan.
   */
  notify(userIds: (string | null | undefined)[], msg: PushMessage): void {
    if (!this.enabled) return;
    const ids = [...new Set(userIds.filter((x): x is string => !!x))];
    if (!ids.length) return;
    void this.deliver(ids, msg).catch((e) => this.logger.error('Error enviando push', e as Error));
  }
  private async deliver(userIds: string[], msg: PushMessage) {
    const rows = await this.subs.createQueryBuilder('s').where('s.userId IN (:...userIds)', { userIds }).getMany();
    const payload = JSON.stringify(msg);
    await Promise.all(
      rows.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await this.subs.delete({ id: s.id });
          else this.logger.warn(`Push falló (${code ?? 'sin código'})`);
        }
      }),
    );
  }
}
