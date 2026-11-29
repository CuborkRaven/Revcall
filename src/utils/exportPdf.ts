import { jsPDF } from 'jspdf';
import type { AppLanguage, AuditRecord, ChecklistRule, CurrencyCode } from '../types/audit';
import {
  formatCurrencyAmount,
  localizeRecord,
  localizeRule,
  translateChannel,
  translateDateLabel,
} from '../i18n/translations';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines.length > 0 ? lines : [''];
}

export async function exportAuditReportPdf(
  records: AuditRecord[],
  checklistRules: ChecklistRule[],
  language: AppLanguage = 'ru',
  defaultCurrency: CurrencyCode = 'RUB'
): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const isEn = language === 'en';
  const isHy = language === 'hy';
  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const MARGIN_X = 76;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const TOP_Y = 76;
  const BOTTOM_Y = PAGE_H - 84;

  const pages: HTMLCanvasElement[] = [];

  const createPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    pages.push(canvas);
    return { canvas, ctx, y: TOP_Y };
  };

  let current = createPage();
  const ensureSpace = (neededHeight: number) => {
    if (current.y + neededHeight > BOTTOM_Y) {
      current = createPage();
    }
  };

  const fontSans = '-apple-system, BlinkMacSystemFont, "SF Pro Display", Manrope, sans-serif';
  const fontMono = '"JetBrains Mono", monospace';

  // Header
  {
    const { ctx } = current;
    ctx.fillStyle = '#09090B';
    ctx.font = `700 34px ${fontSans}`;
    ctx.fillText(
      isEn
        ? 'RevCall — Revenue & Call Audit Report'
        : isHy
        ? 'RevCall — Զանգերի և հասույթի աուդիտի հաշվետվություն'
        : 'RevCall — Отчёт по аудиту обращений',
      MARGIN_X,
      current.y + 28
    );

    const todayStr = new Date().toLocaleDateString(
      isEn ? 'en-US' : isHy ? 'hy-AM' : 'ru-RU',
      {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }
    );
    ctx.fillStyle = '#52525B';
    ctx.font = `500 18px ${fontSans}`;
    ctx.fillText(
      isEn
        ? `Executive Summary · Generated ${todayStr}`
        : isHy
        ? `Փորձնական շրջանի ամփոփում · Ստեղծված է ${todayStr}`
        : `Итоги тестового периода · Сформировано ${todayStr}`,
      MARGIN_X,
      current.y + 62
    );

    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, current.y + 84);
    ctx.lineTo(PAGE_W - MARGIN_X, current.y + 84);
    ctx.stroke();

    current.y += 114;
  }

  // KPI 4-Card Summary
  {
    const total = records.length;
    const target = records.filter((r) => r.isTargetLead).length;
    const lost = records.filter((r) => r.isTargetLead && r.isLostLead).length;
    const lostRevenue = records.reduce(
      (sum, r) => sum + (r.isTargetLead && r.isLostLead ? r.potentialRevenue : 0),
      0
    );

    const kpis = [
      {
        label: isEn ? 'Total Inquiries' : isHy ? 'Ընդամենը դիմումներ' : 'Всего обращений',
        value: String(total),
        isAlert: false,
      },
      {
        label: isEn ? 'Qualified Leads' : isHy ? 'Նպատակային լիդեր' : 'Целевых лидов',
        value: String(target),
        isAlert: false,
      },
      {
        label: isEn ? 'Lost Clients' : isHy ? 'Կորցրած հաճախորդներ' : 'Упущено клиентов',
        value: String(lost),
        isAlert: true,
      },
      {
        label: isEn ? 'Lost Revenue' : isHy ? 'Հասույթի կորուստ' : 'Потери выручки',
        value: formatCurrencyAmount(lostRevenue, language, defaultCurrency),
        isAlert: true,
      },
    ];

    const gap = 18;
    const cardW = (CONTENT_W - gap * 3) / 4;
    const cardH = 114;

    kpis.forEach((kpi, idx) => {
      const x = MARGIN_X + idx * (cardW + gap);
      const y = current.y;
      const { ctx } = current;

      ctx.fillStyle = kpi.isAlert ? '#FFF1F2' : '#FAFAFA';
      ctx.strokeStyle = kpi.isAlert ? '#FECDD3' : '#E4E4E7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = kpi.isAlert ? '#BE123C' : '#52525B';
      ctx.font = `600 15px ${fontSans}`;
      ctx.fillText(kpi.label, x + 18, y + 34);

      ctx.fillStyle = kpi.isAlert ? '#E11D48' : '#09090B';
      ctx.font = `700 28px ${fontMono}`;
      ctx.fillText(kpi.value, x + 18, y + 82);
    });

    current.y += cardH + 40;
  }

  // Active Checklist Rules
  const activeRules = checklistRules
    .filter((r) => r.enabled)
    .map((r) => localizeRule(r, language));

  if (activeRules.length > 0) {
    ensureSpace(120);
    const { ctx } = current;
    ctx.fillStyle = '#09090B';
    ctx.font = `700 22px ${fontSans}`;
    ctx.fillText(
      isEn
        ? `Active Checklist Rules (${activeRules.length})`
        : isHy
        ? `Չեկ-լիստի ակտիվ կանոններ (${activeRules.length})`
        : `Активные правила чек-листа (${activeRules.length})`,
      MARGIN_X,
      current.y
    );
    current.y += 28;

    for (let i = 0; i < activeRules.length; i++) {
      const rule = activeRules[i];
      const critTag = rule.isCritical
        ? isEn
          ? ' [Critical]'
          : isHy
          ? ' [Կրիտիկական]'
          : ' [Критично]'
        : '';
      const prefix = `${i + 1}. ${rule.title}${critTag}`;
      current.ctx.font = `500 16px ${fontSans}`;
      const lines = wrapText(current.ctx, prefix, CONTENT_W - 24);
      ensureSpace(lines.length * 24 + 10);

      for (const line of lines) {
        current.ctx.fillStyle = rule.isCritical ? '#9F1239' : '#3F3F46';
        current.ctx.font = `500 16px ${fontSans}`;
        current.ctx.fillText(line, MARGIN_X + 8, current.y);
        current.y += 24;
      }
      current.y += 4;
    }
    current.y += 24;
  }

  // Calls Breakdown Section Title
  ensureSpace(80);
  current.ctx.fillStyle = '#09090B';
  current.ctx.font = `700 22px ${fontSans}`;
  current.ctx.fillText(
    isEn
      ? 'Detailed Inquiry Breakdown'
      : isHy
      ? 'Դիմումների մանրամասն վերլուծություն'
      : 'Детальный разбор обращений',
    MARGIN_X,
    current.y
  );
  current.y += 26;

  for (const rawRec of records) {
    const rec = localizeRecord(rawRec, language);
    current.ctx.font = `400 16px ${fontSans}`;
    const reasonPrefix = rec.isLostLead
      ? isEn
        ? 'Leak reason'
        : isHy
        ? 'Կորստի պատճառ'
        : 'Причина слива'
      : isEn
      ? 'Outcome'
      : isHy
      ? 'Արդյունք'
      : 'Итог';
    const leakLines = wrapText(
      current.ctx,
      `${reasonPrefix}: ${rec.leakReason}`,
      CONTENT_W - 40
    );
    const mistakeLinesList = rec.mistakes.map((m, idx) =>
      wrapText(current.ctx, `• ${idx + 1}. ${m}`, CONTENT_W - 44)
    );
    const totalMistakeLines = mistakeLinesList.reduce((acc, arr) => acc + arr.length, 0);

    const cardHeight =
      104 +
      leakLines.length * 24 +
      (totalMistakeLines > 0 ? 28 + totalMistakeLines * 22 : 0) +
      26;

    ensureSpace(cardHeight + 18);

    const { ctx } = current;
    const x = MARGIN_X;
    const y = current.y;

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = rec.isLostLead ? '#FDA4AF' : '#D4D4D8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, CONTENT_W, cardHeight, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#09090B';
    ctx.font = `700 19px ${fontSans}`;
    ctx.fillText(rec.clientName, x + 20, y + 34);

    const statusText = !rec.isTargetLead
      ? isEn
        ? 'Non-Target'
        : isHy
        ? 'Ոչ նպատակային'
        : 'Нецелевой'
      : rec.isLostLead
      ? `${isEn ? 'Lost' : isHy ? 'Կորցրած' : 'Упущен'} · ${formatCurrencyAmount(rec.potentialRevenue, language, rec.currency || defaultCurrency)}`
      : isEn
      ? 'Booked'
      : isHy
      ? 'Գրանցված'
      : 'Записан';
    ctx.font = `700 17px ${fontMono}`;
    const statusW = ctx.measureText(statusText).width;
    ctx.fillStyle = rec.isLostLead ? '#E11D48' : '#059669';
    ctx.fillText(statusText, x + CONTENT_W - statusW - 20, y + 34);

    ctx.fillStyle = '#52525B';
    ctx.font = `500 15px ${fontSans}`;
    ctx.fillText(
      `${translateDateLabel(rec.dateLabel, language)}, ${rec.timestamp} · ${translateChannel(
        rec.channel,
        language
      )} (${rec.durationOrLength}) · ${
        isEn ? 'Admin' : isHy ? 'Ադմին' : 'Админ'
      }: ${rec.adminName} · ${
        isEn ? 'Score' : isHy ? 'Գնահատական' : 'Оценка'
      }: ${rec.score}/10 · ${rec.serviceRequested}`,
      x + 20,
      y + 62
    );

    ctx.strokeStyle = '#F4F4F5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 20, y + 78);
    ctx.lineTo(x + CONTENT_W - 20, y + 78);
    ctx.stroke();

    let innerY = y + 104;

    ctx.font = `600 16px ${fontSans}`;
    ctx.fillStyle = rec.isLostLead ? '#9F1239' : '#065F46';
    for (const line of leakLines) {
      ctx.fillText(line, x + 20, innerY);
      innerY += 24;
    }

    if (mistakeLinesList.length > 0) {
      innerY += 8;
      ctx.fillStyle = '#27272A';
      ctx.font = `700 15px ${fontSans}`;
      ctx.fillText(
        isEn
          ? 'Checklist Violations:'
          : isHy
          ? 'Չեկ-լիստի խախտումներ՝'
          : 'Замечания по чек-листу:',
        x + 20,
        innerY
      );
      innerY += 24;

      ctx.font = `400 15px ${fontSans}`;
      ctx.fillStyle = '#52525B';
      for (const mLines of mistakeLinesList) {
        for (const line of mLines) {
          ctx.fillText(line, x + 24, innerY);
          innerY += 22;
        }
      }
    }

    current.y += cardHeight + 18;
  }

  // Page footers
  pages.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, PAGE_H - 60);
    ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 60);
    ctx.stroke();

    ctx.fillStyle = '#71717A';
    ctx.font = `500 14px ${fontSans}`;
    ctx.fillText(
      isEn
        ? 'RevCall · AI Revenue & Call Quality Intelligence'
        : isHy
        ? 'RevCall · Զանգերի և հասույթի ավտոմատ AI-աուդիտ'
        : 'RevCall · Автоматический аудит звонков и выручки',
      MARGIN_X,
      PAGE_H - 34
    );

    const pageLabel = isEn
      ? `Page ${idx + 1} of ${pages.length}`
      : isHy
      ? `Էջ ${idx + 1} / ${pages.length}`
      : `Стр. ${idx + 1} из ${pages.length}`;
    const labelW = ctx.measureText(pageLabel).width;
    ctx.fillText(pageLabel, PAGE_W - MARGIN_X - labelW, PAGE_H - 34);
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297);
  });

  const datePart = new Date().toISOString().slice(0, 10);
  const fileName = `RevCall_Report_${datePart}.pdf`;
  pdf.save(fileName);
  return fileName;
}
