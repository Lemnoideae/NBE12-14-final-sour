import { createContext } from 'react';
import type { LibraryDisplay } from '../utils/libraryDistance';

/** Separate scope keeps the shared stage free of library indicators on visits and comparison screens. */
export const LibraryEffectContext = createContext<LibraryDisplay>(null);
export const CampusLibraryContext = createContext<LibraryDisplay>(null);
