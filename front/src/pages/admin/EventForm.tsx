import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { eventsService } from '@/services/events.service';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Loader2, Save, ArrowLeft, Globe, Upload, X, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import { EventTranslation } from '@/types/events';

export default function EventForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isEditing = Boolean(id);
  const initialRedirectDone = useRef(false);

  const [currentLang, setCurrentLang] = useState<'pt' | 'en' | 'es'>('pt');

  // Estado separado por idioma
  const [translationsData, setTranslationsData] = useState<{
    pt: { name: string; description: string; slug: string };
    en: { name: string; description: string; slug: string };
    es: { name: string; description: string; slug: string };
  }>({
    pt: { name: '', description: '', slug: '' },
    en: { name: '', description: '', slug: '' },
    es: { name: '', description: '', slug: '' },
  });

  // Dados comuns (compartilhados entre idiomas)
  const [commonData, setCommonData] = useState({
    originalName: '',
    eventDate: '',
    address: '',
    city: '',
    state: '',
    country: 'Brasil',
    originalUrl: '',
    status: 'DRAFT' as 'DRAFT' | 'PUBLISHED',
    featured: false,
  });

  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [availableLanguages, setAvailableLanguages] = useState<string[]>(['pt']);

  // Carregar evento se estiver editando
  const { data: event, isLoading, refetch: refetchEvent } = useQuery({
    queryKey: ['event', id],
    queryFn: () => eventsService.getById(parseInt(id!)),
    enabled: isEditing && !!id,
  });

  // Preencher formulário quando dados do evento forem carregados
  useEffect(() => {
    if (event && isEditing) {
      console.log('📦 Evento carregado:', {
        id: event.id,
        translations: event.translations,
        originalName: event.originalName
      });

      // Preencher dados comuns
      setCommonData({
        originalName: event.originalName,
        eventDate: event.eventDate ? event.eventDate.substring(0, 16) : '',
        address: event.address || '',
        city: event.city,
        state: event.state || '',
        country: event.country,
        originalUrl: event.originalUrl,
        status: event.status,
        featured: event.featured,
      });

      // Preencher imagem de preview
      if (event.coverImage) {
        setImagePreview(event.coverImage);
      }

      // Processar traduções
      if (event.translations && event.translations.length > 0) {
        console.log('🔄 Processando traduções:', event.translations);
        
        const langs = event.translations.map(t => t.language);
        setAvailableLanguages(langs.length > 0 ? langs : ['pt']);

        // Preencher dados de cada tradução disponível
        setTranslationsData(prev => {
          const newData = { ...prev };
          event.translations.forEach((t: EventTranslation) => {
            if (t.language === 'pt' || t.language === 'en' || t.language === 'es') {
              newData[t.language] = {
                name: t.name || '',
                description: t.description || '',
                slug: t.slug || '',
              };
            }
          });
          return newData;
        });

        // Se o idioma atual não está entre os disponíveis, mudar para o primeiro disponível
        if (!initialRedirectDone.current && langs.length > 0 && !langs.includes(currentLang)) {
          const targetLang = langs[0] as 'pt' | 'en' | 'es';
          console.log(`🔄 Redirecionando para idioma: ${targetLang}`);
          setCurrentLang(targetLang);
        }
      } else {
        // Se não há traduções, usar originalName como nome padrão
        setTranslationsData(prev => ({
          ...prev,
          pt: {
            name: event.originalName || '',
            description: '',
            slug: '',
          }
        }));
      }

      initialRedirectDone.current = true;
    }
  }, [event, isEditing]);

  // Atualizar campo de tradução específico
  const updateTranslation = (
    lang: 'pt' | 'en' | 'es',
    field: 'name' | 'description' | 'slug',
    value: string
  ) => {
    setTranslationsData(prev => ({
      ...prev,
      [lang]: {
        ...prev[lang],
        [field]: value
      }
    }));
  };

  // Verificar se um idioma tem conteúdo
  const hasContent = (lang: 'pt' | 'en' | 'es') => {
    const data = translationsData[lang];
    return !!(data.name && data.description);
  };

  // Gerar slug do nome
  const generateSlug = (text: string) => {
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Remove accents
      .replace(/[^\w\s-]/g, '') // Remove special characters
      .replace(/\s+/g, '-') // Replace spaces with hyphens
      .replace(/-+/g, '-') // Replace multiple hyphens with single hyphen
      .trim();
  };

  const handleNameChange = (newName: string) => {
    updateTranslation(currentLang, 'name', newName);
    // Auto-gerar slug do nome
    const slug = generateSlug(newName);
    const slugWithLang = `${currentLang}/${slug}`;
    updateTranslation(currentLang, 'slug', slugWithLang);
    // Atualizar também originalName se for PT ou se não houver originalName definido
    if (currentLang === 'pt' || !commonData.originalName) {
      setCommonData(prev => ({ ...prev, originalName: newName }));
    }
  };

  // Mutation para salvar
  const saveMutation = useMutation({
    mutationFn: async (data: any) => {
      if (isEditing) {
        // Modo edição: salvar apenas o idioma atual
        return eventsService.update(parseInt(id!), {
          ...data,
          // Incluir tradução do idioma atual
          name: translationsData[currentLang].name,
          description: translationsData[currentLang].description,
          slug: translationsData[currentLang].slug,
          language: currentLang,
        });
      } else {
        // Modo criação: criar evento com primeira tradução
        const primaryLang = currentLang;
        return eventsService.create({
          ...data,
          name: translationsData[primaryLang].name,
          description: translationsData[primaryLang].description,
          slug: translationsData[primaryLang].slug,
          language: primaryLang,
        });
      }
    },
    onSuccess: async (updatedEvent) => {
      toast({
        title: isEditing ? 'Evento atualizado' : 'Evento criado',
        description: `Tradução em ${currentLang.toUpperCase()} salva com sucesso.`,
      });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      if (isEditing) {
        // Invalidar a query do evento para forçar recarregamento
        queryClient.invalidateQueries({ queryKey: ['event', id] });
        // Aguardar um pouco e então refetch
        await new Promise(resolve => setTimeout(resolve, 300));
        await refetchEvent();
      } else {
        navigate('/admin/events');
      }
    },
    onError: (error: Error) => {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar evento',
        description: error.message,
      });
    },
  });

  // Mutation para deletar
  const deleteMutation = useMutation({
    mutationFn: () => eventsService.delete(parseInt(id!)),
    onSuccess: () => {
      toast({
        title: 'Evento removido',
        description: 'O evento foi removido com sucesso.',
      });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      navigate('/admin/events');
    },
    onError: (error: Error) => {
      toast({
        variant: 'destructive',
        title: 'Erro ao remover evento',
        description: error.message,
      });
    },
  });

  const handleDelete = () => {
    const eventName = translationsData[currentLang].name || commonData.originalName || 'este evento';
    if (confirm(`Tem certeza que deseja remover o evento "${eventName}"? Esta ação não pode ser desfeita.`)) {
      deleteMutation.mutate();
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validar tamanho (10MB)
      const maxSize = 10 * 1024 * 1024;
      if (file.size > maxSize) {
        toast({
          variant: 'destructive',
          title: 'Arquivo muito grande',
          description: 'A imagem não pode exceder 10MB.',
        });
        e.target.value = '';
        return;
      }

      // Validar tipo
      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      if (!allowedTypes.includes(file.type)) {
        toast({
          variant: 'destructive',
          title: 'Tipo de arquivo inválido',
          description: 'Apenas JPEG, JPG, PNG e WEBP são permitidos.',
        });
        e.target.value = '';
        return;
      }

      setCoverImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    }
  };

  const handleRemoveImage = () => {
    setCoverImage(null);
    setImagePreview(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Validar que pelo menos o nome e descrição estão preenchidos
    const currentTranslation = translationsData[currentLang];
    if (!currentTranslation.name || !currentTranslation.description) {
      toast({
        variant: 'destructive',
        title: 'Campos obrigatórios faltando',
        description: 'Preencha nome e descrição antes de salvar.',
      });
      return;
    }

    const submitData: any = { 
      ...commonData,
      // Garantir que originalName esteja preenchido
      originalName: commonData.originalName || translationsData[currentLang].name
    };
    
    // Incluir imagem se houver
    if (coverImage) {
      submitData.coverImage = coverImage;
    }
    if (isEditing && imagePreview && !coverImage) {
      submitData.oldImage = imagePreview;
    }

    saveMutation.mutate(submitData);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/admin/events')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold">
            {isEditing ? 'Editar Evento' : 'Novo Evento'}
          </h1>
          <p className="text-muted-foreground">
            {isEditing ? 'Atualize as informações do evento' : 'Adicione um novo evento'}
          </p>
        </div>
      </div>

      {/* Seletor de Idioma */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-3">
            <Globe className="h-5 w-5 text-muted-foreground" />
            <Label className="text-base font-semibold">Idioma da Edição:</Label>
            <Tabs value={currentLang} onValueChange={(val) => setCurrentLang(val as 'pt' | 'en' | 'es')}>
              <TabsList>
                <TabsTrigger value="pt" className="gap-2">
                  🇧🇷 PT
                  {hasContent('pt') && <Badge variant="secondary" className="text-xs">✓</Badge>}
                </TabsTrigger>
                <TabsTrigger value="en" className="gap-2">
                  🇺🇸 EN
                  {hasContent('en') && <Badge variant="secondary" className="text-xs">✓</Badge>}
                </TabsTrigger>
                <TabsTrigger value="es" className="gap-2">
                  🇪🇸 ES
                  {hasContent('es') && <Badge variant="secondary" className="text-xs">✓</Badge>}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {!isEditing && !hasContent(currentLang) && (
              <Badge variant="outline">Vazio</Badge>
            )}
          </div>
        </CardContent>
      </Card>

      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Informações do Evento ({currentLang.toUpperCase()})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Nome do Evento */}
            <div className="space-y-2">
              <Label htmlFor="name">Nome do Evento *</Label>
              <Input
                id="name"
                value={translationsData[currentLang].name}
                onChange={(e) => handleNameChange(e.target.value)}
                required
                disabled={saveMutation.isPending}
                placeholder="Digite o nome do evento"
              />
            </div>

            {/* Slug */}
            <div className="space-y-2">
              <Label htmlFor="slug">URL Amigável (Slug) *</Label>
              <Input
                id="slug"
                value={translationsData[currentLang].slug}
                onChange={(e) => updateTranslation(currentLang, 'slug', e.target.value)}
                required
                disabled={saveMutation.isPending}
                placeholder={`${currentLang}/nome-do-evento`}
                pattern="^[a-z]{2}/[a-z0-9]+(?:-[a-z0-9]+)*$"
                title="Use formato: pt/nome-do-evento"
              />
              <p className="text-sm text-muted-foreground">
                Slug para URL (ex: {currentLang}/meu-evento). Gerado automaticamente do nome.
              </p>
            </div>

            {/* Descrição */}
            <div className="space-y-2">
              <Label htmlFor="description">Descrição *</Label>
              <RichTextEditor
                content={translationsData[currentLang].description}
                onChange={(html) => updateTranslation(currentLang, 'description', html)}
                className={saveMutation.isPending ? 'opacity-50 pointer-events-none' : ''}
              />
              <p className="text-sm text-muted-foreground">
                Use o editor para formatar o texto com negrito, itálico, listas e mais.
              </p>
            </div>

            {/* Data e Hora */}
            <div className="space-y-2">
              <Label htmlFor="eventDate">Data e Hora do Evento *</Label>
              <Input
                id="eventDate"
                type="datetime-local"
                value={commonData.eventDate}
                onChange={(e) => setCommonData({ ...commonData, eventDate: e.target.value })}
                required
                disabled={saveMutation.isPending}
              />
            </div>

            {/* Endereço */}
            <div className="space-y-2">
              <Label htmlFor="address">Endereço</Label>
              <Input
                id="address"
                value={commonData.address}
                onChange={(e) => setCommonData({ ...commonData, address: e.target.value })}
                disabled={saveMutation.isPending}
                placeholder="Rua, número, bairro"
              />
            </div>

            {/* Cidade, Estado, País */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="city">Cidade *</Label>
                <Input
                  id="city"
                  value={commonData.city}
                  onChange={(e) => setCommonData({ ...commonData, city: e.target.value })}
                  required
                  disabled={saveMutation.isPending}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="state">Estado</Label>
                <Input
                  id="state"
                  value={commonData.state}
                  onChange={(e) => setCommonData({ ...commonData, state: e.target.value })}
                  disabled={saveMutation.isPending}
                  placeholder="SP, RJ, etc"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="country">País *</Label>
                <Input
                  id="country"
                  value={commonData.country}
                  onChange={(e) => setCommonData({ ...commonData, country: e.target.value })}
                  required
                  disabled={saveMutation.isPending}
                />
              </div>
            </div>

            {/* URL Original */}
            <div className="space-y-2">
              <Label htmlFor="originalUrl">URL Original *</Label>
              <Input
                id="originalUrl"
                type="url"
                value={commonData.originalUrl}
                onChange={(e) => setCommonData({ ...commonData, originalUrl: e.target.value })}
                placeholder="https://..."
                required
                disabled={saveMutation.isPending}
              />
            </div>

            {/* Imagem de Capa */}
            <div className="space-y-2">
              <Label>Imagem de Capa</Label>
              <p className="text-sm text-muted-foreground">
                Formatos aceitos: JPEG, JPG, PNG, WEBP (máximo 10MB)
              </p>
              <div className="space-y-4">
                {/* Preview da imagem */}
                {imagePreview && (
                  <div className="relative w-full max-w-md">
                    <img
                      src={imagePreview}
                      alt="Imagem de capa"
                      className="w-full h-48 object-cover rounded-lg border"
                    />
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      className="absolute top-2 right-2 h-8 w-8"
                      onClick={handleRemoveImage}
                      disabled={saveMutation.isPending}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}

                {/* Input de upload */}
                {!imagePreview && (
                  <div className="flex items-center gap-4">
                    <Input
                      id="coverImage"
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      disabled={saveMutation.isPending}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => document.getElementById('coverImage')?.click()}
                      disabled={saveMutation.isPending}
                    >
                      <Upload className="h-4 w-4 mr-2" />
                      Selecionar Imagem de Capa
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Status e Destaque */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="status">Status</Label>
                <Select
                  value={commonData.status}
                  onValueChange={(value: 'DRAFT' | 'PUBLISHED') =>
                    setCommonData({ ...commonData, status: value })
                  }
                  disabled={saveMutation.isPending}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">Rascunho</SelectItem>
                    <SelectItem value="PUBLISHED">Publicado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center space-x-2 pt-8">
                <Switch
                  id="featured"
                  checked={commonData.featured}
                  onCheckedChange={(checked) =>
                    setCommonData({ ...commonData, featured: checked })
                  }
                  disabled={saveMutation.isPending}
                />
                <Label htmlFor="featured">Evento em destaque</Label>
              </div>
            </div>

            <div className="flex justify-between pt-4">
              {/* Botão de excluir (apenas em modo edição) */}
              {isEditing && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={handleDelete}
                  disabled={saveMutation.isPending || deleteMutation.isPending}
                >
                  {deleteMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Excluindo...
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-4 w-4 mr-2" />
                      Excluir
                    </>
                  )}
                </Button>
              )}
              
              {/* Botões de ação (Cancelar e Salvar) */}
              <div className="flex gap-2 ml-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate('/admin/events')}
                  disabled={saveMutation.isPending || deleteMutation.isPending}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={saveMutation.isPending || deleteMutation.isPending}>
                  {saveMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-2" />
                      Salvar
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
