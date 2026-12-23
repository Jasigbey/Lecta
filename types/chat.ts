import { ChatAttachment } from '../lib/chat-attachments';

export interface Message {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
  is_edited?: boolean;
  status?: 'sending' | 'sent' | 'delivered' | 'failed';
  /** Client-only: stable list key that survives the optimistic -> server id swap. */
  clientKey?: string;
  /** Client-only: attachments still being uploaded for this optimistic message. */
  pendingUpload?: PendingUpload;
}

export type UploadItemStatus = 'queued' | 'uploading' | 'done' | 'failed';

export interface PendingUploadItem {
  uri: string;
  name: string;
  size: string;
  mimeType: string;
  type: 'image' | 'document';
  width?: number;
  height?: number;
  status: UploadItemStatus;
  /** Set once the file is uploaded. */
  attachment?: ChatAttachment;
  error?: string;
}

export interface PendingUpload {
  caption: string;
  items: PendingUploadItem[];
  replyTo?: { id: string; senderName: string; text: string };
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
