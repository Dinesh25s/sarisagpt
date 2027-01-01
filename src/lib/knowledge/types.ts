export type Note = {
  id: string;
  title: string;
  notebook: string;
  revision: number;
  tags: string[];
  links: string[];
  filename: string | null;
  extraction_error: string | null;
  origin: string | null;
  updated_at: string;
  pending: boolean;
};
export type Library = {
  notes: Note[];
  automatic: boolean;
  configured: boolean;
};
export type DocumentNote = Note & { body: string };
export const accepted = ".docx,.xlsx,.pdf,.md,.txt,.csv,.jpg,.jpeg,.png,.webp";
