'use strict';
// Public verify page strings. Admin pages are English only.
const STRINGS = {
  en: {
    heading: 'Check your document',
    formLabel: 'Look up by number',
    formHint: 'Enter 4 digits for the year, then / and 13 to 15 digits for the code.',
    formBtn: 'View verification result',
    formIntro: 'Enter the year and registration number printed on your document to check it.',
    formNote: 'Compare the displayed details with the original document.',
    dir: 'ltr', name: 'English', org: 'Consular Affairs', dept: 'Document Verification',
    title: 'Document Verification', intro: 'Details of this document as recorded by the issuing office.',
    fullName: 'Full Name', docType: 'Document Type', date: 'Date', regNo: 'Registration No',
    place: 'Place of Attestation', serial: 'Serial No',
    valid: 'Verified — Valid Document', revoked: 'This document has been revoked',
    revokedNote: 'This document was issued by this office but has since been revoked. Do not accept it.',
    notFound: 'Document not found',
    notFoundNote: 'No document matches this code. Check the code on your document and try again.',
    noId: 'Scan the QR code on the document, or open this page with its registration number.',
    footer: 'Official verification service. Compare the details above with the original document.',
    rateLimited: 'Too many requests. Please wait a minute and try again.',
  },
  fa: {
    heading: 'سند خود را بررسی کنید',
    formLabel: 'جستجو با شماره',
    formHint: 'سال و شماره ثبت درج‌شده روی سند را وارد کنید، مثلاً 1405/316865.',
    formBtn: 'بررسی',
    formIntro: 'سال و شماره ثبت سند خود را برای بررسی وارد کنید.',
    formNote: 'جزئیات نمایش‌داده‌شده را با سند اصلی مقایسه کنید.',
    dir: 'rtl', name: 'دری', org: 'امور قونسلی', dept: 'تصدیق اسناد',
    title: 'تصدیق اسناد', intro: 'مشخصات این سند طبق ثبت دفتر صادرکننده.',
    fullName: 'نام کامل', docType: 'نوع سند', date: 'تاریخ', regNo: 'شماره ثبت',
    place: 'محل تصدیق', serial: 'شماره سریال',
    valid: 'تأیید شد — سند معتبر', revoked: 'این سند باطل شده است',
    revokedNote: 'این سند از سوی این دفتر صادر شده، اما اکنون باطل شده است. آن را نپذیرید.',
    notFound: 'سند یافت نشد',
    notFoundNote: 'هیچ سندی با این کد مطابقت ندارد. کد روی سند را بررسی کرده و دوباره تلاش کنید.',
    noId: 'کد QR روی سند را اسکن کنید، یا این صفحه را با شماره ثبت آن باز کنید.',
    footer: 'خدمت رسمی تصدیق. مشخصات بالا را با سند اصلی مقایسه کنید.',
    rateLimited: 'درخواست‌های زیاد. لطفاً یک دقیقه صبر کرده و دوباره تلاش کنید.',
  },
  ps: {
    heading: 'خپل سند وګورئ',
    formLabel: 'د شمېرې پر بنسټ پلټنه',
    formHint: 'په سند کې ښودل شوی کال او ثبت شمېره ولیکئ، د بېلگې په توګه 1405/316865.',
    formBtn: 'وګورئ',
    formIntro: 'د سند کال او ثبت شمېره چې پر سند ښودل شوې ده ولیکئ.',
    formNote: 'ښودل شوي توضیحات د اصلي سند سره پرتله کړئ.',
    dir: 'rtl', name: 'پښتو', org: 'قونسلي چارې', dept: 'د سندونو تصدیق',
    title: 'د سندونو تصدیق', intro: 'د دې سند جزئیات لکه چې صادرونکي دفتر ثبت کړي.',
    fullName: 'بشپړ نوم', docType: 'د سند ډول', date: 'نېټه', regNo: 'د ثبت شمېره',
    place: 'د تصدیق ځای', serial: 'سریال شمېره',
    valid: 'تصدیق شو — د اعتبار وړ سند', revoked: 'دا سند لغوه شوی دی',
    revokedNote: 'دا سند د دې دفتر لخوا صادر شوی، خو اوس لغوه شوی دی. ونه منئ.',
    notFound: 'سند ونه موندل شو',
    notFoundNote: 'د دې کوډ سره هیڅ سند سمون نه خوري. د سند کوډ وګورئ او بیا هڅه وکړئ.',
    noId: 'د سند QR کوډ سکین کړئ، یا دا پاڼه د ثبت شمېرې سره خلاص کړئ.',
    footer: 'رسمي د تصدیق خدمت. پورتني جزئیات د اصلي سند سره پرتله کړئ.',
    rateLimited: 'ډیرې غوښتنې. مهرباني وکړئ یوه دقیقه انتظار وباسئ او بیا هڅه وکړئ.',
  },
};

const LANGS = Object.keys(STRINGS);
function pickLang(q) {
  return LANGS.includes(q) ? q : 'en';
}

module.exports = { STRINGS, LANGS, pickLang };
