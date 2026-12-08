import { Global, Injectable, Module } from '@nestjs/common';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

const room = (eventId: string) => `event:${eventId}`;

/** Gateway público de solo lectura: los asistentes se unen a la sala del evento. */
@WebSocketGateway({
  cors: { origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(',') },
})
export class RealtimeGateway {
  @WebSocketServer() server: Server;

  @SubscribeMessage('join')
  join(@ConnectedSocket() client: Socket, @MessageBody() eventId: string) {
    if (typeof eventId === 'string' && /^[0-9a-f-]{36}$/i.test(eventId)) client.join(room(eventId));
  }

  @SubscribeMessage('leave')
  leave(@ConnectedSocket() client: Socket, @MessageBody() eventId: string) {
    if (typeof eventId === 'string') client.leave(room(eventId));
  }
}

@Injectable()
export class RealtimeService {
  constructor(private gateway: RealtimeGateway) {}
  /** Notifica a todos los asistentes que el estado del evento cambió. */
  emit(eventId: string, type: 'match' | 'reservations' | 'teams' | 'event', payload?: unknown) {
    this.gateway.server?.to(room(eventId)).emit('event:update', { type, payload });
  }
}

@Global()
@Module({ providers: [RealtimeGateway, RealtimeService], exports: [RealtimeService] })
export class RealtimeModule {}
