import { createFlashforgeServices } from '../connectors/flashforge/src/index.ts';
import { moonrakerOrigin, readResponse } from './connector-http.mjs';

export const createFlashforge = fetcher => createFlashforgeServices({ validOrigin: moonrakerOrigin, readResponse, fetcher });
