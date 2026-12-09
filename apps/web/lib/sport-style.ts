import type { Sport } from './types';
/**
 * Color de cada deporte (tokens en app/globals.css): fútbol verde (cancha), básquet naranja (balón), otro azul.
 * Las clases van completas y literales para que Tailwind las genere.
 */
export const SPORT_STYLE: Record<Sport, { chip: string; stripe: string; selected: string }> = {
  FUTBOL: {
    chip: 'bg-futbol-50 text-futbol-800 ring-futbol-200',
    stripe: 'border-l-futbol-500',
    selected: 'border-futbol-500 bg-futbol-50',
  },
  BASQUETBOL: {
    chip: 'bg-basket-50 text-basket-800 ring-basket-200',
    stripe: 'border-l-basket-500',
    selected: 'border-basket-500 bg-basket-50',
  },
  OTRO: {
    chip: 'bg-otro-50 text-otro-800 ring-otro-200',
    stripe: 'border-l-otro-500',
    selected: 'border-otro-500 bg-otro-50',
  },
};
