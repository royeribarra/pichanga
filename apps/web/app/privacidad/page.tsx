import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LEGAL, LEGAL_LABELS, PRIVACY_POLICY_DATE, PRIVACY_POLICY_VERSION, legalMissing } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Política de privacidad · Pichanga',
  description: 'Qué datos personales tratamos en Pichanga, para qué, quién los ve y cómo ejercer tus derechos.',
};

/** Muestra el dato configurado o, si falta, un aviso resaltado para que no pase desapercibido. */
function Legal({ field }: { field: keyof typeof LEGAL }) {
  const value = LEGAL[field];
  if (value) return <strong>{value}</strong>;
  return <mark className="rounded bg-amber-200 px-1 text-amber-900">[Completar: {LEGAL_LABELS[field]}]</mark>;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="card space-y-3 text-sm leading-relaxed text-stone-800">
      <h2 id={id} className="!text-2xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-stone-300 text-stone-600">
          {head.map((h) => (
            <th key={h} scope="col" className="py-1.5 pr-3 font-bold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-stone-100 align-top">
            {r.map((c, j) =>
              j === 0 ? (
                <th key={j} scope="row" className="py-2 pr-3 font-semibold">
                  {c}
                </th>
              ) : (
                <td key={j} className="py-2 pr-3">
                  {c}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function PrivacyPage() {
  const dev = process.env.NODE_ENV !== 'production';
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-4xl font-bold">Política de privacidad</h1>
        <p className="text-sm text-stone-600">
          Versión {PRIVACY_POLICY_VERSION} · Última actualización: {PRIVACY_POLICY_DATE}
        </p>
      </header>

      {dev && legalMissing.length > 0 && (
        <p role="note" className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
          <strong>Solo visible en desarrollo.</strong> Faltan los datos del responsable ({legalMissing.map((k) => LEGAL_LABELS[k]).join(', ')}). Configúralos con
          las variables <code>NEXT_PUBLIC_LEGAL_NAME</code>, <code>NEXT_PUBLIC_LEGAL_ID</code>, <code>NEXT_PUBLIC_LEGAL_ADDRESS</code> y{' '}
          <code>NEXT_PUBLIC_PRIVACY_EMAIL</code> antes de publicar.
        </p>
      )}

      <Section id="resumen" title="En pocas palabras">
        <ul className="list-disc space-y-1 pl-5">
          <li>Guardamos lo necesario para organizar pichangas: tu cuenta, tus inscripciones y tus resultados.</li>
          <li>Tu celular es opcional. Solo lo ve el organizador de los eventos en los que estás inscrito, para poder contactarte.</li>
          <li>Tu alias y tus estadísticas de juego son públicos. Tu nombre real y tu correo, no.</li>
          <li>No vendemos tus datos y no mostramos publicidad.</li>
          <li>Puedes pedirnos ver, corregir o borrar tus datos cuando quieras.</li>
          <li>Si eres menor de edad, usa la web con el permiso de tu papá, mamá o tutor.</li>
        </ul>
      </Section>

      <Section id="responsable" title="1. Quién es responsable de tus datos">
        <p>
          El responsable del tratamiento (en la ley, el <em>titular del banco de datos personales</em>) es <Legal field="name" />, identificado con{' '}
          <Legal field="id" />, con domicilio en <Legal field="address" />.
        </p>
        <p>
          Para cualquier consulta o solicitud sobre tus datos, escríbenos a <Legal field="email" />. Esa persona de contacto atiende tus pedidos y también a la
          Autoridad Nacional de Protección de Datos Personales.
        </p>
      </Section>

      <Section id="datos" title="2. Qué datos recogemos">
        <Table
          head={['Dato', 'Cuándo', '¿Es obligatorio?']}
          rows={[
            ['Nombre completo', 'Al crear tu cuenta', 'Sí'],
            ['Alias (tu apodo en la cancha)', 'Al crear tu cuenta', 'Sí'],
            ['Correo electrónico', 'Al crear tu cuenta. Sirve para iniciar sesión', 'Sí'],
            ['Si entras con Google: tu nombre, tu correo y un identificador de tu cuenta de Google', 'Cuando eliges «Continuar con Google». No recibimos tu contraseña de Google ni otros datos de tu cuenta', 'No. Puedes usar correo y contraseña'],
            ['Contraseña', 'Al crear tu cuenta. La guardamos cifrada: nadie puede verla', 'Sí'],
            ['Celular', 'Al crear tu cuenta o después, en tu perfil', 'No. Puedes dejarlo vacío'],
            ['Deportes que juegas, posición y nivel', 'Al crear tu cuenta o en tu perfil. El nivel es solo de básquetbol (lo calculas tú y la comunidad lo ajusta con votos)', 'Los deportes sí; la posición no'],
            ['Inscripciones, asistencia, resultados, estadísticas y votos', 'Cuando usas la plataforma', 'Es parte del servicio'],
            ['Comprobantes de pago (imagen)', 'Si pagas tu cupo por la plataforma. La imagen puede mostrar tu nombre o tu cuenta; tapa lo que no haga falta', 'Solo si pagas por la plataforma'],
            ['Tu nombre o apodo en la lista de un organizador', 'Cuando un organizador te anota sin que tengas cuenta', 'No lo ingresas tú'],
            ['Suscripción a notificaciones de tu dispositivo (una dirección técnica que da tu navegador)', 'Solo si activas las notificaciones en tu perfil', 'No. Las desactivas cuando quieras'],
            ['Datos técnicos (por ejemplo, la dirección IP)', 'Los registran nuestros proveedores de infraestructura por seguridad', 'Se generan al usar la web'],
          ]}
        />
        <p>
          <strong>No te pedimos datos sensibles</strong> (como salud, biométricos, creencias o afiliaciones). Por favor, no los subas en los comprobantes ni en
          ningún otro lugar.
        </p>
      </Section>

      <Section id="finalidades" title="3. Para qué usamos tus datos">
        <ul className="list-disc space-y-1 pl-5">
          <li>Crear y mantener tu cuenta, y permitirte iniciar sesión.</li>
          <li>Gestionar tus inscripciones, cupos, listas de espera y pagos de las pichangas.</li>
          <li>Que el organizador pueda armar la lista, verificar tu pago y contactarte si hace falta.</li>
          <li>Armar equipos, llevar el marcador y mostrar estadísticas, votaciones de MVP y niveles.</li>
          <li>
            Si activas las notificaciones, avisarte de tus pichangas: cupo liberado, pago validado o rechazado, reserva vencida o pichanga cancelada (y, si
            organizas, comprobantes por revisar). No enviamos publicidad por este medio.
          </li>
          <li>Mantener la seguridad de la plataforma y prevenir fraudes o abusos.</li>
          <li>Cumplir obligaciones legales y atender tus solicitudes.</li>
        </ul>
        <p>
          <strong>No usamos tus datos para publicidad ni para perfiles comerciales.</strong> Si algún día queremos enviarte avisos o promociones, te pediremos tu
          permiso por separado.
        </p>
      </Section>

      <Section id="quien-ve" title="4. Quién puede ver qué">
        <Table
          head={['Dato', 'Quién lo ve']}
          rows={[
            ['Tu alias, deportes, posición, nivel y estadísticas de juego', 'Cualquier persona que vea las listas, equipos, marcador o estadísticas de un evento'],
            ['Tu nombre completo', 'Tú y los organizadores de los eventos donde estás inscrito'],
            ['Tu celular', 'Tú, los organizadores de los eventos donde tienes una inscripción vigente (si cancelas, vences o te rechazan, dejan de verlo en ese evento) y el administrador de la plataforma'],
            ['Tu correo', 'Tú, el equipo del organizador al que pertenezcas (si eres organizador) y el administrador'],
            ['Tu comprobante de pago', 'Tú y los organizadores del evento'],
            ['Tu nombre o apodo en una lista armada por el organizador', 'Cualquier persona que abra ese evento, sin necesidad de cuenta'],
          ]}
        />
        <p>
          El administrador de la plataforma puede ver los datos de las cuentas para dar soporte y atender solicitudes. Si el organizador publica un número de
          contacto, lo ven las personas con sesión iniciada, para que puedan hacerle consultas.
        </p>
      </Section>

      <Section id="terceros" title="5. Con quién compartimos tus datos">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Organizadores de pichangas</strong>, en lo descrito en la sección 4.
          </li>
          <li>
            <strong>Proveedores de infraestructura</strong>: Amazon Web Services, que aloja la plataforma y la base de datos, y los servicios de dominio y
            certificados. Tratan los datos solo para prestarnos ese servicio.
          </li>
          <li>
            <strong>Google</strong>, solo si eliges «Continuar con Google»: Google nos confirma tu identidad y tu correo. Ese inicio de sesión se rige también
            por la política de privacidad de Google.
          </li>
          <li>
            <strong>El servicio de notificaciones de tu navegador</strong> (por ejemplo, Google para Chrome y Android, Apple para Safari y iPhone, Mozilla
            para Firefox), solo si activas las notificaciones. Les entregamos el aviso cifrado para que lo hagan llegar a tu dispositivo.
          </li>
          <li>
            <strong>Autoridades</strong>, cuando la ley nos lo exija.
          </li>
        </ul>
        <p>No vendemos ni alquilamos tus datos.</p>
        <p>
          Al tocar “WhatsApp” o “Llamar” se abre esa aplicación en tu equipo, que se rige por las condiciones de su propio proveedor. Lo mismo vale para los
          enlaces a mapas y redes sociales.
        </p>
      </Section>

      <Section id="transferencia" title="6. Tus datos viajan fuera del Perú">
        <p>
          Nuestros servidores están en centros de datos de Amazon Web Services ubicados <strong>fuera del Perú</strong> (actualmente en Estados Unidos). Esto se
          llama transferencia internacional de datos. Mantenemos las mismas medidas de seguridad y compromisos de esta política, y los proveedores solo pueden
          usar los datos para prestarnos el servicio.
        </p>
      </Section>

      <Section id="conservacion" title="7. Cuánto tiempo guardamos tus datos">
        <p>
          Guardamos tus datos mientras tengas una cuenta y sean necesarios para las finalidades de la sección 3. Si nos pides eliminar tu cuenta, borramos o
          anonimizamos tus datos personales (incluidos tus comprobantes), salvo lo que la ley nos obligue a conservar o necesitemos para defendernos ante un reclamo.
          Los resultados y estadísticas de partidos ya jugados pueden conservarse de forma que ya no te identifiquen.
        </p>
      </Section>

      <Section id="seguridad" title="8. Cómo protegemos tus datos">
        <ul className="list-disc space-y-1 pl-5">
          <li>Las contraseñas se guardan cifradas, de modo que ni nosotros podemos leerlas.</li>
          <li>La conexión a la plataforma usa HTTPS.</li>
          <li>Cada persona accede solo a lo que su rol necesita (jugador, organizador o administrador).</li>
          <li>Hacemos copias de seguridad de la base de datos.</li>
        </ul>
        <p>
          Ningún sistema es 100 % seguro. Si ocurre un incidente que afecte tus datos, lo comunicaremos a la Autoridad Nacional de Protección de Datos Personales y a
          las personas afectadas en los plazos que establece la ley.
        </p>
      </Section>

      <Section id="derechos" title="9. Tus derechos">
        <p>Puedes, en cualquier momento y sin costo:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Acceder</strong> a los datos que tenemos sobre ti, y pedir una copia (portabilidad, cuando sea posible).
          </li>
          <li>
            <strong>Rectificar</strong> datos incorrectos o desactualizados. Muchos los cambias tú mismo en “Mi perfil”.
          </li>
          <li>
            <strong>Cancelar</strong> (eliminar) tus datos.
          </li>
          <li>
            <strong>Oponerte</strong> a un uso de tus datos.
          </li>
          <li>
            <strong>Revocar tu consentimiento</strong>. Si lo haces no podremos mantener tu cuenta.
          </li>
        </ul>
        <p>
          Escríbenos a <Legal field="email" /> indicando qué quieres hacer. Podemos pedirte que confirmes tu identidad para proteger tus datos. Responderemos dentro
          de los plazos que fija la normativa.
        </p>
        <p>
          Si crees que no atendimos bien tu solicitud, puedes presentar un reclamo ante la{' '}
          <strong>Autoridad Nacional de Protección de Datos Personales</strong> (Ministerio de Justicia y Derechos Humanos del Perú).
        </p>
      </Section>

      <Section id="menores" title="10. Menores de edad">
        <p>
          La plataforma es para personas de <strong>14 años o más</strong>. Si tienes entre 14 y 17 años, úsala con el conocimiento y la autorización de tu papá,
          mamá o tutor. No recogemos a propósito datos de menores de 14 años; si descubrimos una cuenta así, la eliminamos.
        </p>
      </Section>

      <Section id="organizadores" title="11. Si eres organizador">
        <p>
          Cuando anotas en una lista a personas que no tienen cuenta, tú decides esa lista y eres responsable de contar con la autorización de esas personas.
          Escribe solo su nombre o apodo, porque la lista es pública, y no ingreses celulares ni datos sensibles. Usa el celular de los jugadores solo para
          organizar la pichanga.
        </p>
      </Section>

      <Section id="cookies" title="12. Cookies y almacenamiento en tu navegador">
        <p>
          No usamos cookies de publicidad ni de seguimiento, ni herramientas de analítica. Guardamos en tu navegador solo un identificador de sesión, para que
          sigas conectado, hasta que cierres sesión o venza (a los 7 días).
        </p>
      </Section>

      <Section id="cambios" title="13. Cambios en esta política">
        <p>
          Si cambiamos esta política publicaremos la nueva versión en esta página, con su fecha. Si el cambio afecta para qué usamos tus datos, te pediremos que
          la aceptes de nuevo.
        </p>
        <p>
          Esta política se rige por la Ley N.° 29733, Ley de Protección de Datos Personales, y su Reglamento (Decreto Supremo N.° 016-2024-JUS).
        </p>
      </Section>

      <p className="text-center text-sm">
        <Link href="/" className="font-semibold text-brand-700 underline">
          Volver al inicio
        </Link>
      </p>
    </div>
  );
}
