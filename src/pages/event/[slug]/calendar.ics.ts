import { calendarFile, calendarPaths } from '../../../lib/calendar-files.ts';

export const getStaticPaths = () => calendarPaths('en');
export const GET = calendarFile('en');
