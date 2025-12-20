import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { eventSourcesService } from '@/services/eventSources.service';
import { EventSource } from '@/types/events';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Plus, Pencil, Trash2, Loader2, ExternalLink } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

export default function EventSources() {
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<EventSource | null>(null);
  const [formData, setFormData] = useState({ name: '', url: '', active: true });
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Buscar fontes de eventos
  const { data: sources, isLoading } = useQuery({
    queryKey: ['event-sources', searchTerm],
    queryFn: () => eventSourcesService.getAll({ search: searchTerm }),
  });

  // Mutation para criar
  const createSource = useMutation({
    mutationFn: (data: { name: string; url: string; active: boolean }) =>
      eventSourcesService.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-sources'] });
      toast({
        title: 'Fonte criada',
        description: 'A fonte de evento foi criada com sucesso.',
      });
      setIsDialogOpen(false);
      setFormData({ name: '', url: '', active: true });
    },
    onError: (error: Error) => {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar fonte',
        description: error.message,
      });
    },
  });

  // Mutation para atualizar
  const updateSource = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<typeof formData> }) =>
      eventSourcesService.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-sources'] });
      toast({
        title: 'Fonte atualizada',
        description: 'A fonte de evento foi atualizada com sucesso.',
      });
      setIsDialogOpen(false);
      setEditingSource(null);
      setFormData({ name: '', url: '', active: true });
    },
    onError: (error: Error) => {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar fonte',
        description: error.message,
      });
    },
  });

  // Mutation para deletar
  const deleteSource = useMutation({
    mutationFn: (id: number) => eventSourcesService.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-sources'] });
      toast({
        title: 'Fonte excluída',
        description: 'A fonte de evento foi excluída com sucesso.',
      });
    },
    onError: (error: Error) => {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir fonte',
        description: error.message,
      });
    },
  });

  const handleDelete = (id: number, name: string) => {
    if (confirm(`Tem certeza que deseja excluir a fonte "${name}"?`)) {
      deleteSource.mutate(id);
    }
  };

  const handleOpenDialog = (source?: EventSource) => {
    if (source) {
      setEditingSource(source);
      setFormData({ name: source.name, url: source.url, active: source.active });
    } else {
      setEditingSource(null);
      setFormData({ name: '', url: '', active: true });
    }
    setIsDialogOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingSource) {
      updateSource.mutate({ id: editingSource.id, data: formData });
    } else {
      createSource.mutate(formData);
    }
  };

  const filteredSources = (sources || []).filter((source) => {
    if (!searchTerm) return true;
    const searchLower = searchTerm.toLowerCase();
    return (
      source.name.toLowerCase().includes(searchLower) ||
      source.url.toLowerCase().includes(searchLower)
    );
  });

  // Helper para truncar URL
  const truncateUrl = (url: string, maxLength: number = 50): string => {
    if (url.length <= maxLength) return url;
    return url.substring(0, maxLength) + '...';
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Event Sources</h1>
          <p className="text-muted-foreground">
            Gerencie os sites de onde a IA extrairá eventos de música eletrônica
          </p>
        </div>
        <Button onClick={() => handleOpenDialog()}>
          <Plus className="h-4 w-4 mr-2" />
          Nova Fonte
        </Button>
      </div>

      <Card className="mb-4">
        <CardContent className="pt-6">
          <Input
            placeholder="Buscar por nome ou URL..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="max-w-md"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lista de Fontes ({filteredSources.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <TooltipProvider>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[60px]">ID</TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>URL</TableHead>
                  <TableHead className="w-[80px]">Status</TableHead>
                  <TableHead className="w-[100px]">Eventos</TableHead>
                  <TableHead className="w-[150px] text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center">
                      <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                    </TableCell>
                  </TableRow>
                ) : filteredSources.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      {searchTerm ? 'Nenhuma fonte encontrada' : 'Nenhuma fonte cadastrada ainda'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredSources.map((source) => (
                    <TableRow key={source.id}>
                      <TableCell className="font-medium">{source.id}</TableCell>
                      <TableCell className="font-semibold">{source.name}</TableCell>
                      <TableCell>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-blue-600 hover:underline inline-flex items-center gap-1"
                            >
                              {truncateUrl(source.url)}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p className="max-w-xs break-all">{source.url}</p>
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`px-2 py-1 rounded text-xs ${
                            source.active
                              ? 'bg-green-100 text-green-800'
                              : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {source.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </TableCell>
                      <TableCell className="text-center">
                        {source._count?.events || 0}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenDialog(source)}
                            title="Editar"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(source.id, source.name)}
                            disabled={deleteSource.isPending}
                            title="Excluir"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TooltipProvider>
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>
                {editingSource ? 'Editar Fonte de Evento' : 'Nova Fonte de Evento'}
              </DialogTitle>
              <DialogDescription>
                {editingSource
                  ? 'Atualize as informações da fonte de evento.'
                  : 'Adicione uma nova fonte de onde a IA extrairá eventos.'}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="name">Nome</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Nome da fonte"
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="url">URL</Label>
                <Input
                  id="url"
                  type="url"
                  value={formData.url}
                  onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                  placeholder="https://exemplo.com/eventos"
                  required
                />
              </div>
              <div className="flex items-center space-x-2">
                <Switch
                  id="active"
                  checked={formData.active}
                  onCheckedChange={(checked) => setFormData({ ...formData, active: checked })}
                />
                <Label htmlFor="active">Fonte ativa</Label>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDialogOpen(false)}
                disabled={createSource.isPending || updateSource.isPending}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={createSource.isPending || updateSource.isPending}>
                {createSource.isPending || updateSource.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    {editingSource ? 'Atualizando...' : 'Criando...'}
                  </>
                ) : editingSource ? (
                  'Atualizar'
                ) : (
                  'Criar'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

