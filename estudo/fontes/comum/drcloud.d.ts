export interface DrCloud {
  escolher(diz: (texto: string) => void): Promise<{ nome?: string; msg?: string }>;
  lista(): Promise<Map<string, { t: number; s: number; h: string }>>;
  ler(nome: string): Promise<Blob>;
  gravar(nome: string, b: Blob): Promise<void>;
  apagar(nome: string): Promise<void>;
}
export function criarDrCloud(o: { app: string; android: boolean; ler: <T>(k: string, d: T) => Promise<T>; gravar: (k: string, v: unknown) => Promise<void> }): DrCloud;
