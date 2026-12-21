import { calendarFile, calendarPaths } from '../../../../lib/calendar-files.ts';

export const getStaticPaths = () => calendarPaths('es');
export const GET = calendarFile('es');
