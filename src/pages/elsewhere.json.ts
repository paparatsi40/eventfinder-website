import type { APIRoute } from 'astro';
import cities from '../data/cities.json';
import { elsewhereNames } from '../lib/elsewhere.ts';

export const GET: APIRoute = () => Response.json(elsewhereNames(cities));
