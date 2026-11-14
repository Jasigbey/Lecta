import { ChatAttachment } from '../lib/chat-attachments';

export interface Message {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
  is_edited?: boolean;
  status?: 'sending' | 'sent' | 'delivered' | 'failed';
}

export interface ChatParticipant {
  user_id: string;
  profiles: {
    full_name: string | null;
    avatar_url: string | null;
  } | {
    full_name: string | null;
    avatar_url: string | null;
  }[];
}

export interface ChatConversation {
  id: string;
  title?: string;
  is_group?: boolean;
  color_bg?: string;
  color_text?: string;
}

export interface SelectedDocumentInfo {
  id: string;
  name: string;
  size: number;
  url: string;
  mimeType: string;
}
