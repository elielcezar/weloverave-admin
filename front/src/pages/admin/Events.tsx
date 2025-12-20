import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { eventsService } from '@/services/events.service';
import { Event, EventFilters } from '@/types/events';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ExternalLink,
  Trash2,
  Loader2,
  Search,
  Calendar,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { format, formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export default function Events() {
  const [filters, setFilters] = useState<EventFilters>({
    page: 1,
    limit: 20,
    lang: 'pt',
  });
  const [searchTerm, setSearchTerm] = useState('');
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Buscar eventos
  const { data: eventsData, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['events', filters],
    queryFn: () => eventsService.getAll(filters),
    refetchOnWindowFocus: false, // Não refetchar ao focar na janela
  });

  // Mutation para buscar novos eventos
  const searchEvents = useMutation({
    mutationFn: () => eventsService.search(),
    onSuccess: async (data) => {
      toast({
        title: 'Busca concluída!',
        description: data.message,
      });
      
      // Aguardar um pouco para garantir que o backend salvou tudo
      await new Promise(resolve => setTimeout(resolve, 500));
      
      // Invalidar todas as queries de eventos (com qualquer filtro)
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      
      // Forçar refetch da query atual imediatamente
      await refetch();
      
      // Invalidar também as fontes de eventos
      queryClient.invalidateQueries({ queryKey: ['event-sources'] });
    },
    onError: (error: Error) => {
      toast({
        variant: 'destructive',
        title: 'Erro ao buscar eventos',
        description: error.message,
      });
    },
  });

  // Mutation para deletar
  const deleteEvent = useMutation({
    mutationFn: (id: number) => eventsService.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      toast({
        title: 'Evento removido',
        description: 'O evento foi removido com sucesso.',
      });
    },
    onError: (error: Error) => {
      toast({
        variant: 'destructive',
        title: 'Erro ao remover evento',
        description: error.message,
      });
    },
  });

  const events = eventsData?.events || [];
  const pagination = eventsData?.pagination;

  // Atualizar busca com debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchTerm) {
        // Busca por cidade ou país
        setFilters((prev) => ({ ...prev, city: searchTerm, page: 1 }));
      } else {
        setFilters((prev) => ({ ...prev, city: undefined, page: 1 }));
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Formatar data
  const formatEventDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return format(date, "d 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: ptBR });
    } catch {
      return dateString;
    }
  };

  const formatRelativeDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return formatDistanceToNow(date, { addSuffix: true, locale: ptBR });
    } catch {
      return null;
    }
  };

  // Handler para deletar
  const handleDelete = (id: number, name: string) => {
    if (confirm(`Tem certeza que deseja remover o evento "${name}"?`)) {
      deleteEvent.mutate(id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Events</h1>
          <p className="text-muted-foreground">Gerencie eventos de música eletrônica</p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => searchEvents.mutate()}
            disabled={searchEvents.isPending}
            variant="outline"
          >
            {searchEvents.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Buscando...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4 mr-2" />
                Buscar Eventos
              </>
            )}
          </Button>
          <Button onClick={() => navigate('/admin/events/novo')}>
            <Plus className="h-4 w-4 mr-2" />
            Novo Evento
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por cidade..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            <Select
              value={filters.status || 'all'}
              onValueChange={(value) =>
                setFilters({ ...filters, status: value === 'all' ? undefined : value, page: 1 })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="DRAFT">Rascunho</SelectItem>
                <SelectItem value="PUBLISHED">Publicado</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.lang || 'pt'}
              onValueChange={(value) => setFilters({ ...filters, lang: value, page: 1 })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Idioma" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pt">Português</SelectItem>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="es">Español</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Lista de eventos */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>
            {isLoading ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                {pagination?.total || 0} evento(s) encontrado(s)
                {(isFetching || searchEvents.isPending) && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading && !eventsData ? (
            <div className="space-y-4">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-32 w-full" />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="text-center py-12">
              {searchEvents.isPending ? (
                <>
                  <Loader2 className="h-12 w-12 mx-auto text-muted-foreground mb-4 animate-spin" />
                  <p className="text-muted-foreground">
                    Buscando eventos nas fontes cadastradas... Isso pode levar alguns minutos.
                  </p>
                </>
              ) : (
                <>
                  <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">
                    {searchTerm
                      ? 'Nenhum evento encontrado com esse filtro'
                      : 'Nenhum evento cadastrado ainda. Busque eventos nas fontes ou adicione manualmente.'}
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {events.map((event) => (
                <Card key={event.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex gap-4">
                      {/* Imagem */}
                      {event.coverImage ? (
                        <img
                          src={event.coverImage}
                          alt={event.name || event.originalName}
                          className="w-32 h-32 object-cover rounded"
                        />
                      ) : (
                        <div className="w-32 h-32 bg-muted rounded flex items-center justify-center">
                          <Calendar className="h-8 w-8 text-muted-foreground" />
                        </div>
                      )}

                      {/* Conteúdo */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <h3 className="font-semibold text-lg truncate">
                              {event.name || event.originalName}
                            </h3>
                            <div className="flex flex-wrap gap-2 mt-1">
                              <Badge variant={event.status === 'PUBLISHED' ? 'default' : 'secondary'}>
                                {event.status === 'PUBLISHED' ? 'Publicado' : 'Rascunho'}
                              </Badge>
                              {event.featured && <Badge variant="outline">Destaque</Badge>}
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => navigate(`/admin/events/${event.id}/editar`)}
                              title="Editar"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => handleDelete(event.id, event.name || event.originalName)}
                              disabled={deleteEvent.isPending}
                              title="Excluir"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                          <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4" />
                            <span>{formatEventDate(event.eventDate)}</span>
                            <span className="text-xs">({formatRelativeDate(event.eventDate)})</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4" />
                            <span>
                              {event.city}
                              {event.state && `, ${event.state}`}
                              {event.country !== 'Brasil' && ` - ${event.country}`}
                            </span>
                          </div>
                          {event.originalUrl && (
                            <div className="flex items-center gap-2">
                              <ExternalLink className="h-4 w-4" />
                              <a
                                href={event.originalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:underline truncate"
                              >
                                Ver evento original
                              </a>
                            </div>
                          )}
                        </div>

                        {event.description && (
                          <p className="mt-2 text-sm line-clamp-2">{event.description}</p>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Paginação */}
          {pagination && pagination.pages > 1 && (
            <div className="flex items-center justify-between mt-6">
              <p className="text-sm text-muted-foreground">
                Página {pagination.page} de {pagination.pages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setFilters({ ...filters, page: filters.page! - 1 })}
                  disabled={filters.page === 1 || isLoading}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setFilters({ ...filters, page: filters.page! + 1 })}
                  disabled={filters.page === pagination.pages || isLoading}
                >
                  Próxima
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

