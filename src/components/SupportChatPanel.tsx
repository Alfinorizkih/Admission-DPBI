import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCheck, Clock, MessageSquarePlus, Paperclip, Send, ShieldCheck } from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../api/client';
import type { SupportConversation, SupportMessage } from '../types';
import { useToast } from './ToastContext';

const CHAT_CATEGORIES = [
  'Kendala Akun',
  'Formulir Pendaftaran',
  'Unggah Berkas',
  'Revisi Dokumen',
  'CBT / Video',
  'Pengumuman',
  'Lainnya',
];

export function SupportChatPanel() {
  const { pushToast } = useToast();
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [activeConv, setActiveConv] = useState<SupportConversation | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const [newMode, setNewMode] = useState(false);
  const [newCat, setNewCat] = useState('Unggah Berkas');
  const [newSubject, setNewSubject] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [creating, setCreating] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [replyFile, setReplyFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = async (selectId?: number) => {
    try {
      const res = await apiFetch<{ conversations: SupportConversation[] }>('/api/participant/support/conversations', {
        authScope: 'participant',
      });
      setConversations(res.conversations || []);
      const target = selectId || activeConvId || res.conversations?.[0]?.id || null;
      if (target) {
        setActiveConvId(target);
      } else {
        setNewMode(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadMessages = async (convId: number) => {
    try {
      const res = await apiFetch<{ conversation: SupportConversation; messages: SupportMessage[] }>(
        `/api/participant/support/conversations/${convId}/messages`,
        { authScope: 'participant' }
      );
      setActiveConv(res.conversation);
      setMessages(res.messages || []);
    } catch {
      // ignore poll glitch
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    if (!activeConvId) return;
    loadMessages(activeConvId);
    const id = window.setInterval(() => loadMessages(activeConvId), 8000);
    return () => window.clearInterval(id);
  }, [activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleCreateConversation = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await apiFetch<{ id: number }>('/api/participant/support/conversations', {
        method: 'POST',
        authScope: 'participant',
        body: JSON.stringify({ category: newCat, subject: newSubject, message: newMessage }),
      });
      setNewSubject('');
      setNewMessage('');
      setNewMode(false);
      pushToast('success', 'Percakapan bantuan dimulai. Panitia akan segera merespons.');
      await loadConversations(res.id);
      await loadMessages(res.id);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal memulai percakapan.');
    } finally {
      setCreating(false);
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeConvId || (!replyText.trim() && !replyFile)) return;
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('messageText', replyText);
      if (replyFile) fd.append('file', replyFile);
      await apiFetch(`/api/participant/support/conversations/${activeConvId}/messages`, {
        method: 'POST',
        authScope: 'participant',
        body: fd,
      });
      setReplyText('');
      setReplyFile(null);
      await loadMessages(activeConvId);
      await loadConversations(activeConvId);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengirim pesan.');
    } finally {
      setSending(false);
    }
  };

  const statusLabel = (s?: string) =>
    s === 'dibalas'
      ? 'Dibalas Panitia'
      : s === 'selesai'
        ? 'Selesai'
        : s === 'dialihkan'
          ? 'Dialihkan ke Verifikator'
          : 'Menunggu Balasan';

  return (
    <div className="space-y-4">
      <div className="p-4 bg-[#FDF5E6] border border-[#D4A017]/40 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs text-[#6E4F2A]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#B8860B] shrink-0" />
          <span>
            <strong>Privasi Chat 7 Hari:</strong> Pesan dan lampiran di Pusat Bantuan terhapus otomatis setelah 7 hari. Jangan bagikan kata sandi kepada siapa pun.
          </span>
        </div>
        <button
          type="button"
          onClick={() => setNewMode(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold text-[#1A1A24] bg-[#D4A017] rounded-lg cursor-pointer"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          Topik Bantuan Baru
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Conversation Sidebar */}
        <div className="lg:col-span-4 glass-card rounded-2xl p-3 space-y-2 max-h-[520px] overflow-y-auto">
          <p className="px-2 py-1 text-xs font-bold uppercase tracking-wider text-[#6B6B7F]">
            Percakapan Anda ({conversations.length})
          </p>
          {loading ? (
            <div className="h-32 bg-[#E4E6EC]/60 rounded-xl animate-pulse" />
          ) : conversations.length === 0 ? (
            <p className="px-2 py-4 text-xs text-[#6B6B7F]">Belum ada percakapan bantuan. Mulai topik baru di sebelah kanan.</p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setNewMode(false);
                  setActiveConvId(c.id);
                }}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  !newMode && activeConvId === c.id
                    ? 'bg-[#1A1A24] text-white border-[#1A1A24]'
                    : 'bg-white text-[#1A1A24] border-[#E4E6EC] hover:bg-[#FDFBF7]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={!newMode && activeConvId === c.id ? 'text-[#F5D98F] font-semibold' : 'text-[#B8860B] font-semibold'}>
                    {c.category}
                  </span>
                  {c.unreadCount ? (
                    <span className="font-mono-num px-1.5 py-0.5 rounded bg-[#D4A017] text-[#1A1A24] font-bold">
                      {c.unreadCount}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs font-bold mt-1 line-clamp-1">{c.subject}</p>
                <p className={`text-[11px] mt-1 ${!newMode && activeConvId === c.id ? 'text-white/75' : 'text-[#6B6B7F]'}`}>
                  {statusLabel(c.status)} · {c.lastMessageAt?.slice(0, 16)}
                </p>
              </button>
            ))
          )}
        </div>

        {/* Chat Thread or New Topic */}
        <div className="lg:col-span-8 glass-card rounded-2xl overflow-hidden flex flex-col min-h-[480px]">
          {newMode ? (
            <form onSubmit={handleCreateConversation} className="p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-[#1A1A24]">Mulai Percakapan Live Chat Baru</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kategori Kendala</label>
                  <select
                    value={newCat}
                    onChange={(e) => setNewCat(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                  >
                    {CHAT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Topik Singkat *</label>
                  <input
                    type="text"
                    required
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    placeholder="Contoh: Format foto kartu pelajar"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Pesan Pertama *</label>
                <textarea
                  rows={4}
                  required
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Jelaskan kendala atau pertanyaan Anda secara singkat dan jelas..."
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                {conversations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setNewMode(false)}
                    className="px-4 py-2 text-xs font-semibold border border-[#E4E6EC] rounded-xl cursor-pointer"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
                >
                  {creating ? 'Memulai Chat...' : 'Kirim & Mulai Live Chat'}
                </button>
              </div>
            </form>
          ) : activeConv ? (
            <>
              <div className="px-5 py-3.5 bg-white border-b border-[#E4E6EC] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#B8860B]">{activeConv.category}</p>
                  <h3 className="text-sm font-bold text-[#1A1A24]">{activeConv.subject}</h3>
                </div>
                <span className="text-xs font-semibold text-[#6E4F2A] bg-[#FDF5E6] px-2.5 py-1 rounded-lg border border-[#D4A017]/30">
                  {statusLabel(activeConv.status)}
                </span>
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[360px] bg-[#FDFBF7]">
                {messages.map((m) => {
                  const isMe = m.senderType === 'participant';
                  return (
                    <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm space-y-1.5 ${
                          isMe ? 'bg-[#1A1A24] text-white' : 'bg-white border border-[#E4E6EC] text-[#1A1A24]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 text-[11px] opacity-80">
                          <span className="font-bold">{isMe ? 'Anda' : `${m.senderName} · Panitia DPBI`}</span>
                          <span className="font-mono-num">{m.createdAt?.slice(11, 16)}</span>
                        </div>
                        <p className="whitespace-pre-line leading-relaxed">{m.messageText}</p>
                        {m.attachmentFilename && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadWithAuth(
                                `/api/participant/support/attachments/${m.id}`,
                                m.attachmentFilename || 'lampiran',
                                'participant'
                              )
                            }
                            className={`inline-flex items-center gap-1.5 text-xs underline cursor-pointer ${
                              isMe ? 'text-[#F5D98F]' : 'text-[#B8860B]'
                            }`}
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            {m.attachmentFilename}
                          </button>
                        )}
                        {isMe && (
                          <div className="flex items-center justify-end gap-1 text-[10px] opacity-75">
                            {m.isRead ? (
                              <>
                                <CheckCheck className="w-3 h-3 text-[#F5D98F]" />
                                <span>Dibaca panitia</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                <span>Terkirim</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleSendMessage} className="p-3.5 bg-white border-t border-[#E4E6EC] space-y-2">
                {replyFile && (
                  <div className="flex items-center justify-between text-xs bg-[#FDF5E6] px-3 py-1.5 rounded-lg text-[#6E4F2A]">
                    <span className="truncate">Lampiran: {replyFile.name}</span>
                    <button type="button" onClick={() => setReplyFile(null)} className="font-bold cursor-pointer">
                      Hapus
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <label
                    title="Lampirkan gambar atau PDF (maks 5 MB)"
                    className="p-2.5 border border-[#E4E6EC] rounded-xl text-[#4A4A5E] hover:bg-[#FDFBF7] cursor-pointer shrink-0"
                  >
                    <Paperclip className="w-4 h-4" />
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.pdf"
                      className="sr-only"
                      onChange={(e) => setReplyFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Tulis pesan untuk panitia..."
                    className="flex-1 px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                  />
                  <button
                    type="submit"
                    disabled={sending || (!replyText.trim() && !replyFile)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white disabled:opacity-45 rounded-xl cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Kirim</span>
                  </button>
                </div>
              </form>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
