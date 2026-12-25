import { useState } from 'react';
import { App, Button, Empty, Form, Input, Modal, Popconfirm, Select } from 'antd';
import { Copy, ExternalLink, FileCode2, FileText, Mail, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_CATEGORY_OPTIONS } from '../store/seedData';
import { LIMITS } from '../firebase/validators';
import type { MasterDocCategory, MasterDocument } from '../types';
import { formatShortDate } from './StatusIndicator';

export function getDocumentIcon(category: MasterDocCategory) {
  if (category === 'motivation_letter') return Mail;
  if (category === 'others') return FileCode2;
  return FileText;
}

export function MyDocumentsView() {
  const { masterDocuments, addMasterDoc, updateMasterDoc, deleteMasterDoc } = useAppStore();
  const { message } = App.useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingDoc, setEditingDoc] = useState<MasterDocument | null>(null);
  const [form] = Form.useForm<{
    title: string;
    category: MasterDocCategory;
    overleafUrl: string;
    description: string;
  }>();

  const openCreateModal = () => {
    setEditingDoc(null);
    form.resetFields();
    form.setFieldsValue({ category: 'cv' });
    setModalOpen(true);
  };

  const openEditModal = (doc: MasterDocument) => {
    setEditingDoc(doc);
    form.setFieldsValue({
      title: doc.title,
      category: doc.category,
      overleafUrl: doc.overleafUrl,
      description: doc.description,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (values: {
    title: string;
    category: MasterDocCategory;
    overleafUrl: string;
    description: string;
  }) => {
    setSaving(true);
    try {
      if (editingDoc) {
        const ok = await updateMasterDoc(editingDoc.id, {
          title: values.title,
          category: values.category,
          overleafUrl: values.overleafUrl,
          description: values.description || '',
        });
        if (ok) message.success('Template updated in Firestore');
      } else {
        const ok = await addMasterDoc({
          title: values.title,
          category: values.category,
          overleafUrl: values.overleafUrl,
          description: values.description || '',
        });
        if (ok) message.success('Template saved to Firestore');
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      message.success('Overleaf link copied');
    } catch {
      message.info('Copy is unavailable in this browser context.');
    }
  };

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 m-0">
            My Documents
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 mb-0">
            Master Overleaf links and base CV, motivation letter, and supporting templates synced
            via Cloud Firestore.
          </p>
        </div>
        <Button
          type="primary"
          icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={openCreateModal}
          className="h-10 px-4 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Add Template
        </Button>
      </div>

      {masterDocuments.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6">
          <Empty
            description="No master Overleaf templates saved yet."
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          >
            <Button type="primary" onClick={openCreateModal}>
              Add First Template
            </Button>
          </Empty>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {masterDocuments.map((doc) => {
            const Icon = getDocumentIcon(doc.category);
            return (
              <div
                key={doc.id}
                className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Icon className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0 space-y-1">
                    <h2 className="font-display text-base font-semibold text-slate-900 m-0 leading-snug">
                      {doc.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span>{DOCUMENT_CATEGORY_LABELS[doc.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        Updated {formatShortDate(doc.updatedAt)}
                      </span>
                    </div>
                    {doc.description && (
                      <p className="text-sm text-slate-600 m-0 pt-1 leading-relaxed max-w-2xl">
                        {doc.description}
                      </p>
                    )}
                    <a
                      href={doc.overleafUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-sm text-indigo-600 hover:text-indigo-800 hover:underline break-all pt-0.5"
                    >
                      {doc.overleafUrl}
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 lg:pl-0">
                  <Button
                    size="small"
                    icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => void handleCopy(doc.overleafUrl)}
                    className="h-9 px-3"
                  >
                    Copy
                  </Button>
                  <a
                    href={doc.overleafUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-md border border-slate-200 text-slate-700 hover:border-indigo-400 hover:text-indigo-700 transition-colors whitespace-nowrap"
                  >
                    <span>Open</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <Button
                    size="small"
                    type="text"
                    aria-label={`Edit ${doc.title}`}
                    icon={<Pencil className="h-4 w-4 text-slate-500" aria-hidden="true" />}
                    onClick={() => openEditModal(doc)}
                    className="h-9 w-9"
                  />
                  <Popconfirm
                    title="Delete this template?"
                    description="This removes it from your Cloud Firestore workspace."
                    okText="Delete"
                    okButtonProps={{ danger: true }}
                    onConfirm={async () => {
                      const ok = await deleteMasterDoc(doc.id);
                      if (ok) message.success('Template removed');
                    }}
                  >
                    <Button
                      size="small"
                      type="text"
                      aria-label={`Delete ${doc.title}`}
                      icon={
                        <Trash2
                          className="h-4 w-4 text-slate-500 hover:text-red-600"
                          aria-hidden="true"
                        />
                      }
                      className="h-9 w-9"
                    />
                  </Popconfirm>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        title={editingDoc ? 'Edit Overleaf Template' : 'Add Overleaf Template'}
        open={modalOpen}
        confirmLoading={saving}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        okText={editingDoc ? 'Save Changes' : 'Add Template'}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(v) => void handleSubmit(v)} className="pt-2">
          <Form.Item
            label="Document Type"
            name="category"
            rules={[{ required: true, message: 'Select a document type' }]}
          >
            <Select options={DOCUMENT_CATEGORY_OPTIONS} />
          </Form.Item>

          <Form.Item
            label="Template Title"
            name="title"
            rules={[
              { required: true, message: 'Enter a template title' },
              { max: LIMITS.maxTitle, message: `Max ${LIMITS.maxTitle} characters` },
            ]}
          >
            <Input maxLength={LIMITS.maxTitle} placeholder="e.g. Master CV — Software Engineering" />
          </Form.Item>

          <Form.Item
            label="Overleaf URL"
            name="overleafUrl"
            rules={[
              { required: true, message: 'Paste the Overleaf link' },
              { max: LIMITS.maxUrl, message: `Max ${LIMITS.maxUrl} characters` },
            ]}
          >
            <Input maxLength={LIMITS.maxUrl} placeholder="https://www.overleaf.com/project/..." />
          </Form.Item>

          <Form.Item
            label="Description"
            name="description"
            rules={[{ max: LIMITS.maxDocDescription, message: `Max ${LIMITS.maxDocDescription} characters` }]}
          >
            <Input.TextArea
              rows={3}
              maxLength={LIMITS.maxDocDescription}
              placeholder="Explain what this template covers or what changes/skills belong in it."
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
