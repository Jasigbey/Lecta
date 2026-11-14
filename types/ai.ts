export interface ChatAttachment {
  uri: string;
  name: string;
  mimeType: string;
  type: 'image' | 'document';
  base64Data?: string;
}

export interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  timestamp: string;
  isError?: boolean;
  attachment?: ChatAttachment;
}

export interface ChatSession {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface QuickPromptItem {
  id: string;
  title: string;
  icon: any;
  prompt: string;
}
