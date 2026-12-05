// Testes da raiz importam módulos da web (por exemplo, `apps/web/src/replay/sprites.ts`) que importam imagens. O Vite
// resolve as imagens como URL em tempo de execução; aqui só falta o tipo, que na web vem de `vite/client`.
declare module "*.png" {
  const url: string;
  export default url;
}
