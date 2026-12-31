import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCheck, Clock, MessageSquare, Paperclip, Send, ShieldCheck } from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../../api/client';
import type { SupportConversation, SupportMessage } from '../../types';

const STATUS_LABELS: Record<string, string> = {
  menunggu_balasan: 'Menunggu Balasan',
  dibalas: 'Sudah Dibalas',
  selesai: 'Selesai',
  dialihkan: 'Dialihkan ke Koordinator',
};

export function AdminSupportPanel({
  initialConversationId,
  onAction,
}: {
  initialConversationId?: number | null;
  onAction: (msg: string) => void;
}) {
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [activeId, setActiveId] = useState<number | null>(initialConversationId ?? null);
  const [activeConv, setActiveConv] = useState<any>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const [replyText, setReplyText] = useState('');
  const [replyFile, setReplyFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);

  const [internalNote, setInternalNote] = useState('');
  const [convStatus, setConvStatus] = useState('dibalas');

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadInbox = async (keepSelection = true) => {
    const q = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
    const res = await apiFetch<{ conversations: SupportConversation[] }>(`/api/admin/support/conversations${q}`, {
      authScope: 'staff',
    });
    setConversations(res.conversations || []);
    setLoading(false);
    if (initialConversationId && res.conversations.some((c) => c.id === initialConversationId)) {
      setActiveId(initialConversationId);
    } else if (!keepSelection || (!activeId && res.conversations.length > 0)) {
      setActiveId(res.conversations[0]?.id ?? null);
    }
  };

  const loadMessages = async (convId: number) => {
    const res = await apiFetch<{ conversation: any; messages: SupportMessage[] }>(
      `/api/admin/support/conversations/${convId}/messages`,
      { authScope: 'staff' }
    );
    setActiveConv(res.conversation);
    setConvStatus(res.conversation.status);
    setInternalNote(res.conversation.internal_note || '');
    setMessages(res.messages || []);
  };

  useEffect(() => {
    loadInbox();
  }, [statusFilter, initialConversationId]);

  useEffect(() => {
    if (!activeId) return;
    loadMessages(activeId);
    const id = window.setInterval(() => loadMessages(activeId), 8000);
    return () => window.clearInterval(id);
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeId || (!replyText.trim() && !replyFile)) return;
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('messageText', replyText);
      if (replyFile) fd.append('file', replyFile);
      await apiFetch(`/api/admin/support/conversations/${activeId}/messages`, {
        method: 'POST',
        authScope: 'staff',
        body: fd,
      });
      setReplyText('');
      setReplyFile(null);
      await loadMessages(activeId);
      await loadInbox(true);
    } catch (err) {
      onAction(err instanceof Error ? err.message : 'Gagal mengirim balasan chat.');
    } finally {
      setSending(false);
    }
  };

  const handleUpdateMeta = async (nextStatus?: string) => {
    if (!activeId) return;
    await apiFetch(`/api/admin/support/conversations/${activeId}`, {
      method: 'PATCH',
      authScope: 'staff',
      body: JSON.stringify({
        status: nextStatus || convStatus,
        internalNote,
      }),
    });
    onAction('Status tiket & catatan internal panitia diperbarui.');
    await loadMessages(activeId);
    await loadInbox(true);
  };

  const selectedMeta = conversations.find((c) => c.id === activeId);

  return (
    <div className="bg-white border border-[#E4E6EC] rounded-2xl overflow-hidden shadow-sm">
      <div className="p-5 border-b border-[#E4E6EC] flex flex-wrap items-center justify-between gap-3 bg-[#FDFBF7]">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="w-5 h-5 text-[#B8860B]" />
          <div>
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Inbox Live Chat Pusat Bantuan</h2>
            <p className="text-xs text-[#636675]">
              Balas pertanyaan peserta secara real-time. Pesan otomatis dibersihkan setiap 7 hari demi privasi data.
            </p>
          </div>
        </div>
        <select
          aria-label="Filter Status Live Chat"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 text-xs border border-[#E4E6EC] rounded-xl bg-white"
        >
          <option value="">Semua Status</option>
          <option value="menunggu_balasan">Menunggu Balasan</option>
          <option value="dibalas">Sudah Dibalas</option>
          <option value="dialihkan">Dialihkan</option>
          <option value="selesai">Selesai</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        {/* Left Thread List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E4E6EC] divide-y divide-[#E4E6EC] max-h-[600px] overflow-y-auto">
          {loading ? (
            <p className="p-5 text-xs text-[#636675]">Memuat daftar percakapan...</p>
          ) : conversations.length === 0 ? (
            <p className="p-5 text-xs text-[#636675]">Belum ada percakapan bantuan dari peserta.</p>
          ) : (
            conversations.map((c) => {
              const active = c.id === activeId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1 ${
                    active ? 'bg-[#FDF5E6]' : 'hover:bg-[#FDFBF7]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1A1A24] truncate">{c.participantName}</span>
                    {(c.unreadCount || 0) > 0 && (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-[#D4A017] text-[#1A1A24] rounded-full font-mono-num">
                        {c.unreadCount} baru
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-[#1A1A24] line-clamp-1">{c.subject}</p>
                  <div className="flex items-center justify-between text-[11px] text-[#636675]">
                    <span>
                      {c.category} {c.registrationNumber ? `· ${c.registrationNumber}` : ''}
                    </span>
                    <span className="font-semibold text-[#6E4F2A]">{STATUS_LABELS[c.status] || c.status}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Conversation Thread */}
        <div className="lg:col-span-8 flex flex-col justify-between bg-[#FDFBF7]/40">
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-[#636675]">
              <MessageSquare className="w-8 h-8 text-[#D4A017] mb-2" />
              <p>Pilih salah satu percakapan di sebelah kiri untuk membaca dan membalas pesan peserta.</p>
            </div>
          ) : (
            <>
              {/* Header Meta + Internal Note */}
              <div className="p-4 bg-white border-b border-[#E4E6EC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#1A1A24]">{activeConv.subject}</h3>
                    <p className="text-xs text-[#636675]">
                      {selectedMeta?.participantName} ({selectedMeta?.participantEmail}) ·{' '}
                      {selectedMeta?.registrationNumber || 'Belum terdaftar batch'}
                    </p>
                  </div>
                  <select
                    aria-label="Ubah Status Tiket Chat"
                    value={convStatus}
                    onChange={(e) => {
                      setConvStatus(e.target.value);
                      handleUpdateMeta(e.target.value);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold border border-[#E4E6EC] rounded-xl bg-white"
                  >
                    <option value="menunggu_balasan">Menunggu Balasan</option>
                    <option value="dibalas">Sudah Dibalas</option>
                    <option value="dialihkan">Dialihkan ke Koordinator</option>
                    <option value="selesai">Selesai</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    placeholder="Catatan internal panitia (tidak terlihat peserta)..."
                    value={internalNote}
                    onChange={(e) => setInternalNote(e.target.value)}
                    className="flex-1 min-w-[200px] px-3 py-1.5 border border-[#E4E6EC] rounded-xl bg-[#FDFBF7]"
                  />
                  <button
                    type="button"
                    onClick={() => handleUpdateMeta()}
                    className="px-3 py-1.5 font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-xl bg-white hover:bg-[#FDF5E6] cursor-pointer"
                  >
                    Simpan Catatan
                  </button>
                </div>
              </div>

              {/* Messages List */}
              <div className="flex-1 p-4 space-y-3 max-h-[360px] overflow-y-auto">
                <div className="p-2.5 bg-white border border-[#E4E6EC] rounded-xl flex items-center gap-2 text-[11px] text-[#636675]">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Kanal resmi panitia ADMISSION DPBI · Retensi otomatis 7 hari aktif.</span>
                </div>

                {messages.map((m) => {
                  const isStaff = m.senderType === 'admin';
                  return (
                    <div key={m.id} className={`flex flex-col ${isStaff ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs space-y-1.5 shadow-sm ${
                          isStaff
                            ? 'bg-[#1A1A24] text-white rounded-br-sm'
                            : 'bg-white border border-[#E4E6EC] text-[#1A1A24] rounded-bl-sm'
                        }`}
                      >
                        <p className={`text-[10px] font-bold ${isStaff ? 'text-[#F5D98F]' : 'text-[#B8860B]'}`}>
                          {m.senderName} · {isStaff ? 'Panitia DPBI' : 'Peserta'}
                        </p>
                        <p className="leading-relaxed whitespace-pre-wrap">{m.messageText}</p>
                        {m.attachmentFilename && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadWithAuth(
                                `/api/admin/support/attachments/${m.id}`,
                                m.attachmentFilename || 'lampiran',
                                'staff'
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] underline cursor-pointer ${
                              isStaff ? 'bg-white/10 text-[#F5D98F]' : 'bg-[#FDFBF7] text-[#1A1A24] border border-[#E4E6EC]'
                            }`}
                          >
                            <Paperclip className="w-3 h-3" />
                            {m.attachmentFilename}
                          </button>
                        )}
                      </div>
                      <span className="mt-1 px-1 text-[10px] text-[#636675] flex items-center gap-1 font-mono-num">
                        <Clock className="w-2.5 h-2.5" />
                        {String(m.createdAt || '').slice(0, 16)}
                        {isStaff && m.isRead && <CheckCheck className="w-3 h-3 text-emerald-600 ml-1" />}
                      </span>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {/* Reply Input */}
              <form onSubmit={handleSendReply} className="p-4 bg-white border-t border-[#E4E6EC] space-y-2">
                {replyFile && (
                  <div className="flex items-center justify-between text-xs bg-[#FDF5E6] px-3 py-1.5 rounded-lg">
                    <span className="truncate font-semibold text-[#1A1A24]">Lampiran: {replyFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setReplyFile(null)}
                      className="text-red-700 font-semibold cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="p-2.5 border border-[#E4E6EC] rounded-xl text-[#4B4E5C] hover:bg-[#FDFBF7] cursor-pointer">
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
                    placeholder="Tulis balasan resmi panitia untuk peserta..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    className="flex-1 min-w-[200px] px-3.5 py-2 text-xs border border-[#E4E6EC] rounded-xl"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sending ? 'Mengirim...' : 'Kirim Balasan'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
