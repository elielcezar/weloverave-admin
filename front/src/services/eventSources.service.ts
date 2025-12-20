import apiClient, { handleApiError } from '@/lib/api-client';
import { EventSource, EventSourceFormData } from '@/types/events';

export const eventSourcesService = {
  /**
   * Listar todas as fontes de eventos
   */
  async getAll(filters?: { search?: string; active?: boolean }): Promise<EventSource[]> {
    try {
      const response = await apiClient.get<EventSource[]>('/event-sources', { params: filters });
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Obter fonte de evento por ID
   */
  async getById(id: number): Promise<EventSource> {
    try {
      const response = await apiClient.get<EventSource>(`/event-sources/${id}`);
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Criar nova fonte de evento
   */
  async create(data: EventSourceFormData): Promise<EventSource> {
    try {
      const response = await apiClient.post<EventSource>('/event-sources', data);
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Atualizar fonte de evento
   */
  async update(id: number, data: Partial<EventSourceFormData>): Promise<EventSource> {
    try {
      const response = await apiClient.put<EventSource>(`/event-sources/${id}`, data);
      return response.data;
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },

  /**
   * Deletar fonte de evento
   */
  async delete(id: number): Promise<void> {
    try {
      await apiClient.delete(`/event-sources/${id}`);
    } catch (error) {
      throw new Error(handleApiError(error));
    }
  },
};

