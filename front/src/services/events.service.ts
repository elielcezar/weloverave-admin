import apiClient, { handleApiError } from '@/lib/api-client';
import {
  Event,
  EventsResponse,
  EventFormData,
  EventFilters,
  SearchEventsResponse,
  GenerateTranslationsRequest,
  GenerateTranslationsResponse
} from '@/types/events';

export const eventsService = {
  /**
   * Listar todos os eventos
   */
  async getAll(filters?: EventFilters): Promise<EventsResponse> {
    try {
      const response = await apiClient.get<EventsResponse>('/events', { params: filters });
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Obter evento por ID
   */
  async getById(id: number, lang?: string): Promise<Event> {
    try {
      const params = lang ? { lang } : {};
      const response = await apiClient.get<Event>(`/events/${id}`, { params });
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Obter evento por slug
   */
  async getBySlug(lang: string, slug: string): Promise<Event> {
    try {
      const response = await apiClient.get<Event>(`/events/${lang}/${slug}`);
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Criar novo evento com upload de imagem
   */
  async create(data: EventFormData & { name?: string; description?: string; slug?: string; language?: string }): Promise<Event> {
    try {
      const formData = new FormData();

      // Adicionar campos obrigatórios
      formData.append('originalName', data.originalName);
      formData.append('eventDate', data.eventDate);
      formData.append('city', data.city);
      formData.append('country', data.country);
      formData.append('originalUrl', data.originalUrl);

      // Adicionar campos opcionais
      if (data.address) formData.append('address', data.address);
      if (data.state) formData.append('state', data.state);
      if (data.status) formData.append('status', data.status);
      if (data.featured !== undefined) formData.append('featured', data.featured.toString());

      // Adicionar campos de tradução se fornecidos (sempre enviar se definidos, mesmo se vazios)
      if (data.name !== undefined) formData.append('name', data.name);
      if (data.description !== undefined) formData.append('description', data.description);
      if (data.slug !== undefined) formData.append('slug', data.slug);
      if (data.language !== undefined) formData.append('language', data.language);

      // Adicionar imagem
      if (data.coverImage) {
        formData.append('coverImage', data.coverImage);
      }

      console.log('📦 FormData pronto para enviar evento');

      const response = await apiClient.post<Event>('/events', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Atualizar evento
   */
  async update(id: number, data: Partial<EventFormData> & { name?: string; description?: string; slug?: string; language?: string }): Promise<Event> {
    try {
      const formData = new FormData();

      // Adicionar campos que foram fornecidos
      if (data.originalName) formData.append('originalName', data.originalName);
      if (data.eventDate) formData.append('eventDate', data.eventDate);
      if (data.city) formData.append('city', data.city);
      if (data.country) formData.append('country', data.country);
      if (data.originalUrl) formData.append('originalUrl', data.originalUrl);
      if (data.address !== undefined) formData.append('address', data.address);
      if (data.state !== undefined) formData.append('state', data.state);
      if (data.status) formData.append('status', data.status);
      if (data.featured !== undefined) formData.append('featured', data.featured.toString());

      // Adicionar campos de tradução se fornecidos (sempre enviar se definidos, mesmo se vazios)
      if (data.name !== undefined) formData.append('name', data.name);
      if (data.description !== undefined) formData.append('description', data.description);
      if (data.slug !== undefined) formData.append('slug', data.slug);
      if (data.language !== undefined) formData.append('language', data.language);

      // Adicionar imagem antiga (para permitir remoção)
      if (data.oldImage !== undefined) {
        formData.append('oldImage', data.oldImage);
      }

      // Adicionar nova imagem
      if (data.coverImage) {
        formData.append('coverImage', data.coverImage);
      }

      console.log(`📦 [UPDATE] FormData pronto para atualizar evento`, {
        name: data.name,
        description: data.description?.substring(0, 50) + '...',
        slug: data.slug,
        language: data.language
      });

      const response = await apiClient.put<Event>(`/events/${id}`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Deletar evento
   */
  async delete(id: number): Promise<void> {
    try {
      await apiClient.delete(`/events/${id}`);
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Buscar novos eventos de todas as fontes
   */
  async search(): Promise<SearchEventsResponse> {
    try {
      console.log('🔍 Buscando novos eventos...');
      const response = await apiClient.post<SearchEventsResponse>('/events/search');
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Gerar traduções automáticas de um evento usando IA
   */
  async generateTranslations(
    eventId: number,
    data: GenerateTranslationsRequest
  ): Promise<GenerateTranslationsResponse> {
    try {
      console.log(`🤖 Gerando traduções para evento #${eventId}`);

      const response = await apiClient.post<GenerateTranslationsResponse>(
        `/events/${eventId}/generate-translations`,
        data
      );

      console.log('✅ Traduções geradas pela IA:', Object.keys(response.data.translations));
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },
};

