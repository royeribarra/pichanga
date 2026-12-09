import Link from 'next/link';
import { Field } from '@/components/ui';
/** Casilla obligatoria de consentimiento (la API rechaza el registro sin ella). */
export function PrivacyConsent() {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="acceptPrivacy" required className="mt-1 h-4 w-4 shrink-0" />
      <span>
        Leí y acepto la{' '}
        <Link href="/privacidad" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">
          Política de privacidad<span className="sr-only"> (se abre en una pestaña nueva)</span>
        </Link>{' '}
        y que usen mis datos para organizar las pichangas.
      </span>
    </label>
  );
}
export function AliasField({ defaultValue }: { defaultValue?: string }) {
  return (
    <Field label="Alias (cómo te verán en cancha)" id="alias">
      <input
        id="alias"
        name="alias"
        required
        minLength={3}
        maxLength={20}
        defaultValue={defaultValue}
        pattern="[\p{L}\p{N}._\-]{3,20}"
        title="3 a 20 caracteres: letras, números, punto, guion o guion bajo"
        autoComplete="nickname"
        className="input"
      />
    </Field>
  );
}
export function LevelField() {
  return (
    <Field label="Tu nivel de básquetbol (1.0 a 5.0, autoevaluado)" id="level">
      <input id="level" name="level" type="number" min={1} max={5} step={0.5} defaultValue={3} required className="input" />
    </Field>
  );
}
/** Separador entre el botón de Google y el formulario con correo. */
export function OrDivider({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3 text-xs text-stone-500" role="separator">
      <span className="h-px flex-1 bg-stone-200" />
      {text}
      <span className="h-px flex-1 bg-stone-200" />
    </div>
  );
}
