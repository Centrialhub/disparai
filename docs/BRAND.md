# Identidade Dispare360°

A interface utiliza o nome **Dispare360°** e os elementos visuais das referências enviadas pelo usuário. Os arquivos para web foram preparados a partir dessas referências: wordmark branco/verde com fundo transparente e símbolo D/play para ícone e navegação compacta. Os PNGs estão em `public/brand`; não são um novo arquivo vetorial oficial da marca.

## Uso das cores

| Uso                       | Cor                                      |
| ------------------------- | ---------------------------------------- |
| Base da navegação e login | Grafite `#0c1016`                        |
| Fundo claro               | `#f6f7f9`                                |
| Texto no tema claro       | `#252d38`                                |
| Ação principal            | Verde fechado `#176f52` com texto branco |
| Realce funcional          | Verde discreto `#167353`                 |
| Marca / indicador pontual | Verde vivo `#4df000`                     |

O verde fluorescente fica na marca e no pequeno indicador lateral do menu ativo. Não aplicar em grandes fundos, cartões, textos corridos ou em todos os botões. O destaque principal da visão geral é grafite. Cores de diagnóstico mantêm o significado de entrega, falha, pendência e atendimento.

O tema escuro usa grafite, superfícies neutras e verde dessaturado. O tema claro mantém áreas brancas e cinza, sem transformar a aplicação inteira em uma superfície escura.

## Aplicação

- Wordmark completo na navegação expandida e no login.
- Símbolo D/play no menu compacto, favicon e ícone de instalação.
- Nome da marca no título da aba, carregamento, busca, rodapé e textos visíveis.
- Nome técnico do repositório, variáveis de ambiente, projeto Supabase, URLs e chaves de armazenamento local mantidos para preservar integrações e preferências existentes.
- Não alterar a identidade da CentrialHub nem as instâncias da Evolution.

A verificação inclui renderização das imagens, navegação recolhida/expandida, tema escuro, login mobile, ausência de rolagem horizontal e regressão das rotas existentes. Não há operação de envio associada à identidade visual.
