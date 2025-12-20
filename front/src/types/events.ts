// Event types
export interface Event {
  id: number;
  eventSourceId?: number;
  originalName: string;
  eventDate: string;
  address?: string;
  city: string;
  state?: string;
  country: string;
  originalUrl: string;
  coverImage?: string;
  status: 'DRAFT' | 'PUBLISHED';
  featured: boolean;
  createdAt: string;
  updatedAt: string;
  eventSource?: EventSource;
  translations?: EventTranslation[];
  // Campos traduzidos (quando lang específica)
  name?: string;
  description?: string;
  slug?: string;
}

export interface EventTranslation {
  id: number;
  eventId: number;
  language: string;
  name: string;
  description: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventSource {
  id: number;
  name: string;
  url: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    events: number;
  };
}

export interface EventFormData {
  originalName: string;
  eventDate: string;
  address?: string;
  city: string;
  state?: string;
  country: string;
  originalUrl: string;
  status?: 'DRAFT' | 'PUBLISHED';
  featured?: boolean;
  coverImage?: File;
  oldImage?: string;
}

export interface EventFilters {
  page?: number;
  limit?: number;
  status?: string;
  city?: string;
  country?: string;
  featured?: boolean;
  startDate?: string;
  endDate?: string;
  lang?: string;
}

export interface EventsResponse {
  events: Event[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export interface SearchEventsResponse {
  message: string;
  stats: {
    sourcesProcessed: number;
    sourcesWithError: number;
    eventsFound: number;
    eventsNew: number;
    eventsDuplicate: number;
  };
  status: string;
}

export interface EventSourceFormData {
  name: string;
  url: string;
  active?: boolean;
}

export interface TranslationData {
  language: string;
  name: string;
  description: string;
}

export interface GenerateTranslationsRequest {
  originalLanguage: 'pt' | 'en' | 'es';
  name: string;
  description: string;
}

export interface GenerateTranslationsResponse {
  success: boolean;
  translations: {
    [key: string]: {
      name: string;
      description: string;
      slug?: string;
    };
  };
}

