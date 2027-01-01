import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { copyText } from '../../hooks/useCopyToClipboard';
import { appVersion } from '../../lib/appVersion';
import {
  reportBody,
  reportDevice,
  reportFormUrl,
  reportScreen,
  REPORT_TEXT_MAX,
  type ReportContext,
  type ReportDraft,
} from '../../lib/feedbackReport';
import { submitFeedback } from '../../lib/feedbackSubmit';

export type ReportStatus =
  | { type: 'writing' }
  | { type: 'sending' }
  | { type: 'sent'; issueUrl?: string }
  /** `detail` is GitHub's or the server's own message; absent when nobody has a token. */
  | { type: 'failed'; detail?: string }
  /** GitHub's form was opened; `rest`: the text was too long for it, is it on the clipboard? */
  | { type: 'opened'; rest?: 'copied' | 'not_copied' };

const EMPTY: ReportDraft = { kind: 'problem', title: '', text: '' };

/** State of one report; it outlives the dialog, so closing it by accident loses nothing. */
export function useFeedbackReport(pathname: string) {
  const [draft, setDraft] = useState(EMPTY);
  const [status, setStatus] = useState<ReportStatus>({ type: 'writing' });

  const context: ReportContext = {
    version: appVersion(),
    screen: reportScreen(pathname),
    device: reportDevice(
      window.matchMedia('(pointer: coarse)').matches,
      Capacitor.isNativePlatform(),
    ),
  };
  const form = reportFormUrl(draft, context);

  const send = async () => {
    setStatus({ type: 'sending' });
    try {
      const result = await submitFeedback(
        draft.title.trim(),
        reportBody(draft, context),
        draft.kind,
      );
      setStatus(
        result.success
          ? { type: 'sent', issueUrl: result.issueUrl }
          : { type: 'failed', detail: result.code === 'no_token' ? undefined : result.error },
      );
    } catch (e: unknown) {
      setStatus({ type: 'failed', detail: e instanceof Error ? e.message : undefined });
    }
  };

  const edit = (change: Partial<ReportDraft>) => {
    setDraft((d) => ({ ...d, ...change }));
    // Changed after GitHub's form was opened: a new text that nobody has seen yet
    setStatus((s) => (s.type === 'opened' ? { type: 'writing' } : s));
  };

  /** Fills in a report the app wrote; a draft of the user keeps its words and gets the text below. */
  const prefill = (report: ReportDraft) => {
    setDraft((d) => {
      if (d.text.includes(report.text)) return d;
      if (d.text.trim() === '')
        return { ...report, title: d.title.trim() ? d.title : report.title };
      return { ...d, text: `${d.text}\n\n${report.text}`.slice(0, REPORT_TEXT_MAX) };
    });
    setStatus({ type: 'writing' });
  };

  /** Runs beside the link to the form, which the browser opens itself. */
  const formOpened = async () => {
    if (!form.shortened) return setStatus({ type: 'opened' });
    const copied = await copyText(draft.text.trim());
    setStatus({ type: 'opened', rest: copied ? 'copied' : 'not_copied' });
  };

  /** A report that left the app is done with; anything else stays for the next time. */
  const closed = () => {
    if (status.type === 'sending') return;
    if (status.type === 'sent' || status.type === 'opened') setDraft(EMPTY);
    setStatus({ type: 'writing' });
  };

  return {
    draft,
    edit,
    prefill,
    status,
    ready: draft.title.trim() !== '' && draft.text.trim() !== '',
    formUrl: form.url,
    send,
    formOpened,
    closed,
  };
}

export type FeedbackReport = ReturnType<typeof useFeedbackReport>;
