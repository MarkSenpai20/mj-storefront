'use strict';

/* Pure helpers — safe to evaluate outside the browser for unit testing */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeText(value) {
  return String(value ?? '').trim().toLowerCase();
}

function isSafeUrl(rawUrl) {
  const value = String(rawUrl ?? '').trim();
  if (!value) return false;
  if (value.startsWith('./') || value.startsWith('../') || value.startsWith('#')) {
    return true;
  }
  try {
    const parsed = new URL(value, 'https://example.invalid');
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

function formatChecksumShort(checksum) {
  const clean = String(checksum ?? '').trim();
  if (!clean) return '';
  if (clean.length <= 16) return clean;
  return `${clean.slice(0, 8)}...${clean.slice(-8)}`;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function parseYouTubeId(rawUrl) {
  const value = String(rawUrl ?? '').trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let candidate = '';

    if (host === 'youtu.be') {
      candidate = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        candidate = parsed.searchParams.get('v') || '';
      } else {
        const match = parsed.pathname.match(/^\/(?:embed|shorts|v)\/([^/?#]+)/);
        candidate = match ? match[1] : '';
      }
    } else {
      return '';
    }

    return YOUTUBE_ID_RE.test(candidate) ? candidate : '';
  } catch {
    return '';
  }
}

function buildYouTubeEmbedUrl(rawUrl) {
  const id = parseYouTubeId(rawUrl);
  return id ? `https://www.youtube-nocookie.com/embed/${id}` : '';
}

function buildYouTubeWatchUrl(rawUrl) {
  const id = parseYouTubeId(rawUrl);
  return id ? `https://www.youtube.com/watch?v=${id}` : '';
}

function getPrimaryEmail(contacts) {
  if (!Array.isArray(contacts)) return '';
  const match = contacts.find(
    (entry) => normalizeText(entry.id) === 'email' || normalizeText(entry.label) === 'email'
  );
  if (!match) return '';
  const candidate = String(match.copyValue || match.handle || '').trim();
  if (candidate.includes('@')) return candidate;
  const rawUrl = String(match.url || '').trim();
  if (rawUrl.toLowerCase().startsWith('mailto:')) {
    return rawUrl.slice(7).split('?')[0].trim();
  }
  return '';
}

function buildMailtoHref(email, appTitle) {
  const cleanEmail = String(email ?? '').trim();
  if (!cleanEmail) return '';
  const subject = appTitle
    ? `Source Code Inquiry: ${appTitle}`
    : 'Software & Source Code Inquiry';
  const body = appTitle
    ? `Hello,\n\nI would like to inquire about licensing or source access for ${appTitle}.\n\nBest regards,`
    : 'Hello,\n\nI would like to get in touch regarding your software releases.\n\nBest regards,';
  return `mailto:${cleanEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function validateData(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Manifest root must be a JSON object.');
  }
  if (!Array.isArray(payload.apps)) {
    throw new Error('Manifest must contain an "apps" array.');
  }
  const brand = payload.brand && typeof payload.brand === 'object' ? payload.brand : {};
  const contacts = Array.isArray(payload.contacts) ? payload.contacts : [];
  const apps = payload.apps.map((item, index) => {
    const pricing = normalizeText(item.pricing) === 'paid' ? 'paid' : 'free';
    const platforms = Array.isArray(item.platforms)
      ? item.platforms.map((p) => String(p).trim()).filter(Boolean)
      : [];
    const downloads = Array.isArray(item.downloads)
      ? item.downloads.filter((d) => d && d.label && isSafeUrl(d.url))
      : [];
    return {
      id: String(item.id || `app-${index + 1}`),
      title: String(item.title || `Untitled App ${index + 1}`),
      summary: String(item.summary || ''),
      description: String(item.description || item.summary || ''),
      pricing,
      priceLabel: String(item.priceLabel || (pricing === 'paid' ? 'Source Licensing' : 'Free Release')),
      platforms,
      version: String(item.version || '').trim(),
      releaseTag: String(item.releaseTag || '').trim(),
      fileSize: String(item.fileSize || '').trim(),
      checksum: String(item.checksum || '').trim(),
      downloadUrl: isSafeUrl(item.downloadUrl) ? String(item.downloadUrl).trim() : '',
      downloads,
      image: isSafeUrl(item.image) ? String(item.image).trim() : '',
      imageTone: item.imageTone === 'dark' ? 'dark' : 'light',
      videoUrl: String(item.videoUrl ?? '').trim(),
      sourceAvailable: Boolean(item.sourceAvailable),
      repoVisibility: String(item.repoVisibility || 'Private').trim(),
      highlights: Array.isArray(item.highlights)
        ? item.highlights.map((h) => String(h).trim()).filter(Boolean)
        : [],
    };
  });
  return { brand, contacts, apps };
}

function filterApps(apps, filters) {
  const query = normalizeText(filters && filters.query);
  const pricing = normalizeText(filters && filters.pricing) || 'all';
  const platform = normalizeText(filters && filters.platform) || 'all';

  return (Array.isArray(apps) ? apps : []).filter((app) => {
    if (pricing !== 'all' && normalizeText(app.pricing) !== pricing) {
      return false;
    }
    if (platform !== 'all') {
      const hasPlatform = app.platforms.some((p) => normalizeText(p) === platform);
      if (!hasPlatform) return false;
    }
    if (query) {
      const haystack = [
        app.title,
        app.summary,
        app.description,
        app.version,
        app.releaseTag,
        app.pricing,
        app.priceLabel,
        app.platforms.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

function buildFallbackMarkup(app) {
  const toneClass = app.imageTone === 'dark' ? ' is-dark' : '';
  const platforms = app.platforms.length ? app.platforms.join(' · ') : 'Build';
  const versionText = app.version ? `v${app.version}` : 'Release';
  return `
    <div class="media-fallback${toneClass}" aria-hidden="true">
      <p class="fallback-kicker">${escapeHtml(app.releaseTag || platforms)}</p>
      <p class="fallback-title">${escapeHtml(app.title)}</p>
      <p class="fallback-meta">${escapeHtml(versionText)} · ${escapeHtml(platforms)}</p>
    </div>
  `;
}

/* Browser Application Controller */

if (typeof document !== 'undefined') {
  const state = {
    data: null,
    filters: {
      query: '',
      pricing: 'all',
      platform: 'all',
    },
    toastTimer: null,
    lastFocused: null,
  };

  const dom = {
    brandName: document.getElementById('brand-name'),
    repoStatusLine: document.getElementById('repo-status-line'),
    heroTitle: document.getElementById('hero-title'),
    heroTagline: document.getElementById('hero-tagline'),
    licensingNote: document.getElementById('licensing-note'),
    footerBrand: document.getElementById('footer-brand'),
    footerCopy: document.getElementById('footer-copy'),
    footerLinks: document.getElementById('footer-links'),
    metricTotal: document.getElementById('metric-total'),
    metricFree: document.getElementById('metric-free'),
    metricPaid: document.getElementById('metric-paid'),
    resultCount: document.getElementById('result-count'),
    searchInput: document.getElementById('search-input'),
    pricingFilters: document.getElementById('pricing-filters'),
    platformFilters: document.getElementById('platform-filters'),
    catalogState: document.getElementById('catalog-state'),
    appGrid: document.getElementById('app-grid'),
    headerContactBtn: document.getElementById('header-contact-btn'),
    detailsModal: document.getElementById('details-modal'),
    detailsKicker: document.getElementById('details-kicker'),
    detailsTitle: document.getElementById('details-title'),
    detailsBody: document.getElementById('details-body'),
    detailsFooter: document.getElementById('details-footer'),
    detailsCloseBtn: document.getElementById('details-close-btn'),
    contactModal: document.getElementById('contact-modal'),
    contactKicker: document.getElementById('contact-kicker'),
    contactTitle: document.getElementById('contact-title'),
    contactBody: document.getElementById('contact-body'),
    contactFooterActions: document.getElementById('contact-footer-actions'),
    contactCloseBtn: document.getElementById('contact-close-btn'),
    toast: document.getElementById('toast'),
  };

  function showToast(message) {
    if (!dom.toast) return;
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      dom.toast.hidden = true;
    }, 2200);
  }

  async function copyToClipboard(text, label) {
    const value = String(text ?? '').trim();
    if (!value) return;
    let copied = false;
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      document.body.removeChild(textarea);
    }
    showToast(copied ? `Copied ${label}` : `Unable to copy ${label}`);
  }

  function openDialog(dialogEl, focusEl) {
    if (!dialogEl) return;
    state.lastFocused = document.activeElement;
    if (typeof dialogEl.showModal === 'function') {
      if (!dialogEl.open) dialogEl.showModal();
    } else {
      dialogEl.setAttribute('open', '');
    }
    const bodyEl = dialogEl.querySelector('.modal-body');
    if (bodyEl) bodyEl.scrollTop = 0;
    if (focusEl && typeof focusEl.focus === 'function') {
      focusEl.focus({ preventScroll: true });
    }
  }

  function stopModalMedia(dialogEl) {
    if (!dialogEl) return;
    dialogEl.querySelectorAll('iframe').forEach((frame) => {
      frame.setAttribute('src', 'about:blank');
      frame.removeAttribute('src');
    });
  }

  function closeDialog(dialogEl) {
    if (!dialogEl) return;
    stopModalMedia(dialogEl);
    if (typeof dialogEl.close === 'function' && dialogEl.open) {
      dialogEl.close();
    } else {
      dialogEl.removeAttribute('open');
    }
    if (state.lastFocused && typeof state.lastFocused.focus === 'function') {
      state.lastFocused.focus();
      state.lastFocused = null;
    }
  }

  function attachImageFallback(containerEl, app) {
    const img = containerEl.querySelector('img[data-fallback-img="true"]');
    if (!img) return;
    img.addEventListener('error', () => {
      img.parentElement.innerHTML = buildFallbackMarkup(app);
    });
  }

  function renderBrandAndChrome() {
    const { brand, contacts, apps } = state.data;
    const brandName = brand.name || 'Build Archive';

    document.title = `${brandName} — Software Releases & Licensing`;
    dom.brandName.textContent = brandName;
    dom.footerBrand.textContent = brandName;

    if (brand.headline) dom.heroTitle.textContent = brand.headline;
    if (brand.tagline) dom.heroTagline.textContent = brand.tagline;
    if (brand.repoStatus) dom.repoStatusLine.textContent = brand.repoStatus;
    if (brand.licensingNote) dom.licensingNote.textContent = brand.licensingNote;
    if (brand.copyright) dom.footerCopy.textContent = brand.copyright;

    const freeCount = apps.filter((a) => a.pricing === 'free').length;
    const paidCount = apps.filter((a) => a.pricing === 'paid').length;
    dom.metricTotal.textContent = String(apps.length);
    dom.metricFree.textContent = String(freeCount);
    dom.metricPaid.textContent = String(paidCount);

    dom.footerLinks.innerHTML = contacts
      .map((contact) => {
        const label = escapeHtml(contact.label || contact.id);
        const safeHref = isSafeUrl(contact.url) ? contact.url : '';
        if (safeHref) {
          const isExternal = safeHref.startsWith('http');
          const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
          return `<a class="footer-link" href="${escapeHtml(safeHref)}"${attrs}>${label}</a>`;
        }
        return `<button type="button" class="footer-link" data-copy-value="${escapeHtml(
          contact.copyValue || contact.handle
        )}" data-copy-label="${label}">${label}: ${escapeHtml(contact.handle)}</button>`;
      })
      .join('');
  }

  function buildSourceStatusText(app) {
    if (app.sourceAvailable) {
      return `${app.repoVisibility} repo · Source licensing available`;
    }
    return `${app.repoVisibility} repo · Compiled binary only`;
  }

  function renderCardHtml(app) {
    const isPaid = app.pricing === 'paid';
    const priceTag = isPaid ? 'Paid' : 'Free';
    const metaParts = [priceTag];
    if (app.version) metaParts.push(`v${app.version}`);
    if (app.fileSize) metaParts.push(app.fileSize);

    const specParts = [];
    if (app.platforms.length) specParts.push(app.platforms.join(' / '));
    if (app.releaseTag) specParts.push(app.releaseTag);

    const mediaInner = app.image
      ? `<img class="card-media-img" src="${escapeHtml(app.image)}" alt="${escapeHtml(
          app.title
        )} interface preview" loading="lazy" referrerpolicy="no-referrer" data-fallback-img="true" />`
      : buildFallbackMarkup(app);

    let actionHtml = '';
    if (isPaid) {
      actionHtml = `
        <button type="button" class="btn btn-primary" data-action="contact" data-app-id="${escapeHtml(app.id)}">
          Negotiate Source / Contact
        </button>
        <button type="button" class="btn btn-outline" data-action="details" data-app-id="${escapeHtml(app.id)}">
          Details
        </button>
      `;
    } else {
      const downloadBtn = app.downloadUrl
        ? `<a class="btn btn-primary" href="${escapeHtml(
            app.downloadUrl
          )}" target="_blank" rel="noopener noreferrer" download>Download</a>`
        : `<button type="button" class="btn btn-primary" data-action="details" data-app-id="${escapeHtml(
            app.id
          )}">View Release</button>`;

      const checksumBtn = app.checksum
        ? `<button type="button" class="btn btn-ghost mono" data-action="copy-checksum" data-app-id="${escapeHtml(
            app.id
          )}" aria-label="Copy SHA-256 checksum for ${escapeHtml(app.title)}">SHA-256</button>`
        : '';

      actionHtml = `
        ${downloadBtn}
        ${checksumBtn}
        <button type="button" class="btn btn-outline" data-action="details" data-app-id="${escapeHtml(app.id)}">
          Details
        </button>
      `;
    }

    const hasVideoGuide = Boolean(parseYouTubeId(app.videoUrl));
    const videoIndicatorHtml = hasVideoGuide
      ? `<span class="video-indicator" aria-label="Includes video guide">[VIDEO GUIDE]</span>`
      : '';

    return `
      <article class="app-card" data-app-id="${escapeHtml(app.id)}" data-pricing="${escapeHtml(app.pricing)}">
        <button type="button" class="card-media-btn" data-action="details" data-app-id="${escapeHtml(
          app.id
        )}" aria-label="Inspect ${escapeHtml(app.title)} details">
          ${mediaInner}
        </button>

        <div class="card-content">
          <p class="card-meta-line">
            <span class="meta-emphasis">${escapeHtml(metaParts[0])}</span>
            ${metaParts
              .slice(1)
              .map((part) => `<span aria-hidden="true">·</span><span>${escapeHtml(part)}</span>`)
              .join('')}
            ${videoIndicatorHtml}
          </p>

          <button type="button" class="card-title-btn" data-action="details" data-app-id="${escapeHtml(
            app.id
          )}">
            <h3 class="card-title">${escapeHtml(app.title)}</h3>
          </button>

          <p class="card-summary">${escapeHtml(app.summary)}</p>

          <p class="card-specs">${specParts.map((part) => escapeHtml(part)).join(' · ')}</p>

          <p class="source-indicator${app.sourceAvailable ? ' is-available' : ''}">
            ${escapeHtml(buildSourceStatusText(app))}
          </p>

          <div class="card-actions">
            ${actionHtml}
          </div>
        </div>
      </article>
    `;
  }

  function renderCatalog() {
    if (!state.data) return;
    const total = state.data.apps.length;
    const filtered = filterApps(state.data.apps, state.filters);
    dom.resultCount.textContent = `${filtered.length} of ${total}`;

    if (filtered.length === 0) {
      dom.appGrid.hidden = true;
      dom.appGrid.innerHTML = '';
      dom.catalogState.hidden = false;
      dom.catalogState.className = 'catalog-state';
      dom.catalogState.innerHTML = `
        <p class="state-title">No matching releases</p>
        <p class="state-body">Adjust your search term or clear active pricing and platform filters.</p>
        <div class="state-actions">
          <button type="button" class="btn btn-primary" id="reset-filters-btn">Reset filters</button>
        </div>
      `;
      const resetBtn = document.getElementById('reset-filters-btn');
      if (resetBtn) {
        resetBtn.addEventListener('click', resetFilters);
      }
      return;
    }

    dom.catalogState.hidden = true;
    dom.appGrid.hidden = false;
    dom.appGrid.innerHTML = filtered.map(renderCardHtml).join('');

    dom.appGrid.querySelectorAll('.app-card').forEach((cardEl) => {
      const appId = cardEl.getAttribute('data-app-id');
      const app = state.data.apps.find((a) => a.id === appId);
      if (app) attachImageFallback(cardEl, app);
    });
  }

  function renderErrorState(message) {
    dom.repoStatusLine.textContent = 'Registry unavailable';
    dom.metricTotal.textContent = '—';
    dom.metricFree.textContent = '—';
    dom.metricPaid.textContent = '—';
    dom.resultCount.textContent = '0 of 0';
    dom.appGrid.hidden = true;
    dom.appGrid.innerHTML = '';
    dom.catalogState.hidden = false;
    dom.catalogState.className = 'catalog-state is-error';
    dom.catalogState.innerHTML = `
      <p class="state-title">Unable to load catalog manifest</p>
      <p class="state-body">${escapeHtml(
        message || 'Failed to fetch ./data.json. Confirm the file exists next to index.html and is valid JSON.'
      )}</p>
      <div class="state-actions">
        <button type="button" class="btn btn-primary" id="retry-load-btn">Retry</button>
      </div>
    `;
    const retryBtn = document.getElementById('retry-load-btn');
    if (retryBtn) {
      retryBtn.addEventListener('click', loadManifest);
    }
  }

  function updateSegmentedState(container, dataAttr, activeValue) {
    if (!container) return;
    container.querySelectorAll('.seg-btn').forEach((btn) => {
      const isMatch = normalizeText(btn.getAttribute(dataAttr)) === normalizeText(activeValue);
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });
  }

  function resetFilters() {
    state.filters.query = '';
    state.filters.pricing = 'all';
    state.filters.platform = 'all';
    dom.searchInput.value = '';
    updateSegmentedState(dom.pricingFilters, 'data-pricing', 'all');
    updateSegmentedState(dom.platformFilters, 'data-platform', 'all');
    renderCatalog();
  }

  function openDetailsModal(appId) {
    if (!state.data) return;
    const app = state.data.apps.find((a) => a.id === appId);
    if (!app) return;

    const isPaid = app.pricing === 'paid';
    const kickerParts = [isPaid ? 'Paid' : 'Free'];
    if (app.version) kickerParts.push(`v${app.version}`);
    if (app.releaseTag) kickerParts.push(app.releaseTag);

    dom.detailsKicker.textContent = kickerParts.join(' · ');
    dom.detailsTitle.textContent = app.title;

    const previewInner = app.image
      ? `<img src="${escapeHtml(app.image)}" alt="${escapeHtml(
          app.title
        )} preview screenshot" referrerpolicy="no-referrer" data-fallback-img="true" />`
      : buildFallbackMarkup(app);

    const highlightsHtml = app.highlights.length
      ? `<ul class="modal-highlights">${app.highlights
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join('')}</ul>`
      : '';

    const checksumHtml = app.checksum
      ? `
        <div class="spec-item is-full">
          <span class="spec-label">SHA-256 Checksum</span>
          <div class="checksum-row">
            <p class="spec-value" title="${escapeHtml(app.checksum)}">${escapeHtml(
              app.checksum
            )}</p>
            <button type="button" class="btn btn-outline btn-close" data-copy-value="${escapeHtml(
              app.checksum
            )}" data-copy-label="SHA-256">Copy hash</button>
          </div>
        </div>
      `
      : '';

    const artifactsHtml =
      !isPaid && app.downloads.length
        ? `
          <div>
            <p class="spec-label" style="margin-bottom:0.375rem;">Release Assets</p>
            <div class="artifact-list">
              ${app.downloads
                .map(
                  (asset) => `
                  <div class="artifact-row">
                    <div class="artifact-info">
                      <p class="artifact-name">${escapeHtml(asset.label)}</p>
                      <p class="artifact-meta">${escapeHtml(asset.fileSize || 'GitHub Release Asset')}</p>
                    </div>
                    <a class="btn btn-outline" href="${escapeHtml(
                      asset.url
                    )}" target="_blank" rel="noopener noreferrer" download>Download</a>
                  </div>
                `
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    const noticeHtml = isPaid
      ? `
        <div class="notice-box">
          <p class="notice-title">Private Repository Notice</p>
          <p class="notice-text">
            Binaries are not publicly downloadable for this system. Use the contact
            options below to discuss source code licensing, custom builds, or deployment.
          </p>
        </div>
      `
      : `
        <div class="notice-box">
          <p class="notice-title">Unsigned Build Notice</p>
          <p class="notice-text">
            Windows SmartScreen and Android "Unknown Sources" warnings may appear for
            unsigned direct-release builds. Verify the published SHA-256 checksum
            before running downloaded files.
          </p>
        </div>
      `;

    const embedUrl = buildYouTubeEmbedUrl(app.videoUrl);
    const watchUrl = buildYouTubeWatchUrl(app.videoUrl);
    const videoSectionHtml = embedUrl
      ? `
        <section class="guide-video-section" aria-labelledby="guide-video-heading">
          <p class="spec-label" id="guide-video-heading">Guide Video</p>
          <div class="video-frame">
            <iframe
              src="${escapeHtml(embedUrl)}"
              title="${escapeHtml(app.title)} video guide"
              loading="lazy"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              referrerpolicy="strict-origin-when-cross-origin"
              allowfullscreen
            ></iframe>
          </div>
          <a class="video-fallback-link mono" href="${escapeHtml(watchUrl)}" target="_blank" rel="noopener noreferrer">
            Watch on YouTube
          </a>
        </section>
      `
      : '';

    dom.detailsBody.innerHTML = `
      <div class="modal-preview">${previewInner}</div>
      <p class="modal-description">${escapeHtml(app.description)}</p>
      ${highlightsHtml}
      ${videoSectionHtml}
      <div class="spec-grid">
        <div class="spec-item">
          <span class="spec-label">Version</span>
          <p class="spec-value">${escapeHtml(app.version ? `v${app.version}` : '—')}</p>
        </div>
        <div class="spec-item">
          <span class="spec-label">Release Tag</span>
          <p class="spec-value">${escapeHtml(app.releaseTag || '—')}</p>
        </div>
        <div class="spec-item">
          <span class="spec-label">Platforms</span>
          <p class="spec-value">${escapeHtml(app.platforms.join(', ') || '—')}</p>
        </div>
        <div class="spec-item">
          <span class="spec-label">Package / Size</span>
          <p class="spec-value">${escapeHtml(app.fileSize || '—')}</p>
        </div>
        <div class="spec-item">
          <span class="spec-label">Repository</span>
          <p class="spec-value">${escapeHtml(app.repoVisibility)}</p>
        </div>
        <div class="spec-item">
          <span class="spec-label">Source Licensing</span>
          <p class="spec-value">${app.sourceAvailable ? 'Available for negotiation' : 'Not offered'}</p>
        </div>
        ${checksumHtml}
      </div>
      ${artifactsHtml}
      ${noticeHtml}
    `;

    attachImageFallback(dom.detailsBody, app);

    if (isPaid) {
      const email = getPrimaryEmail(state.data.contacts);
      const mailto = buildMailtoHref(email, app.title);
      dom.detailsFooter.innerHTML = `
        <button type="button" class="btn btn-outline" data-action="contact" data-app-id="${escapeHtml(
          app.id
        )}">View Contact Handles</button>
        ${
          mailto
            ? `<a class="btn btn-primary" href="${escapeHtml(mailto)}">Email Source Inquiry</a>`
            : `<button type="button" class="btn btn-primary" data-action="contact" data-app-id="${escapeHtml(
                app.id
              )}">Negotiate Source / Contact</button>`
        }
      `;
    } else {
      const primaryDownload = app.downloadUrl
        ? `<a class="btn btn-primary" href="${escapeHtml(
            app.downloadUrl
          )}" target="_blank" rel="noopener noreferrer" download>Download Release</a>`
        : '';
      const copyShort = app.checksum
        ? `<button type="button" class="btn btn-outline mono" data-copy-value="${escapeHtml(
            app.checksum
          )}" data-copy-label="SHA-256">Copy ${escapeHtml(formatChecksumShort(app.checksum))}</button>`
        : '';
      dom.detailsFooter.innerHTML = `${copyShort}${primaryDownload}`;
    }

    openDialog(dom.detailsModal, dom.detailsCloseBtn);
  }

  function openContactModal(appId) {
    if (!state.data) return;
    const app = appId ? state.data.apps.find((a) => a.id === appId) : null;
    const email = getPrimaryEmail(state.data.contacts);
    const mailto = buildMailtoHref(email, app ? app.title : '');

    if (app) {
      dom.contactKicker.textContent = `Source Code Inquiry · ${app.title}`;
      dom.contactTitle.textContent = `Negotiate: ${app.title}`;
    } else {
      dom.contactKicker.textContent = 'Direct Channels';
      dom.contactTitle.textContent = 'Contact & Licensing';
    }

    const introText = app
      ? `Reach out via email or any listed channel to request private repository access, licensing terms, or a custom build for ${app.title}.`
      : 'Use any channel below to ask about releases, report issues, or negotiate private-source licensing.';

    const rowsHtml = state.data.contacts
      .map((contact) => {
        const label = escapeHtml(contact.label || contact.id);
        const handle = escapeHtml(contact.handle || contact.copyValue || '');
        const copyValue = escapeHtml(contact.copyValue || contact.handle || '');
        const safeHref = isSafeUrl(contact.url)
          ? contact.id === 'email' && mailto
            ? mailto
            : contact.url
          : '';
        const isExternal = safeHref.startsWith('http');
        const linkAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';

        return `
          <div class="contact-row">
            <div class="contact-meta">
              <span class="contact-label">${label}</span>
              ${
                safeHref
                  ? `<a class="contact-handle" href="${escapeHtml(safeHref)}"${linkAttrs}>${handle}</a>`
                  : `<span class="contact-handle">${handle}</span>`
              }
            </div>
            <div class="contact-actions">
              <button type="button" class="btn btn-outline btn-close" data-copy-value="${copyValue}" data-copy-label="${label}" aria-label="Copy ${label}">Copy</button>
              ${
                safeHref
                  ? `<a class="btn btn-ghost btn-close" href="${escapeHtml(safeHref)}"${linkAttrs} aria-label="Open ${label}">Open</a>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    dom.contactBody.innerHTML = `
      <p class="contact-intro">${escapeHtml(introText)}</p>
      <div class="contact-list">${rowsHtml}</div>
    `;

    dom.contactFooterActions.innerHTML = mailto
      ? `<a class="btn btn-primary" href="${escapeHtml(mailto)}">Compose Email</a>`
      : '';

    if (dom.detailsModal && dom.detailsModal.open) {
      closeDialog(dom.detailsModal);
    }
    openDialog(dom.contactModal, dom.contactCloseBtn);
  }

  function handleActionClick(event) {
    const copyBtn = event.target.closest('[data-copy-value]');
    if (copyBtn) {
      event.stopPropagation();
      copyToClipboard(
        copyBtn.getAttribute('data-copy-value'),
        copyBtn.getAttribute('data-copy-label') || 'value'
      );
      return true;
    }

    const actionEl = event.target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.getAttribute('data-action');
      const appId = actionEl.getAttribute('data-app-id');
      if (action === 'details' && appId) {
        event.stopPropagation();
        openDetailsModal(appId);
        return true;
      }
      if (action === 'contact' && appId) {
        event.stopPropagation();
        openContactModal(appId);
        return true;
      }
      if (action === 'copy-checksum' && appId && state.data) {
        event.stopPropagation();
        const app = state.data.apps.find((a) => a.id === appId);
        if (app && app.checksum) {
          copyToClipboard(app.checksum, 'SHA-256');
        }
        return true;
      }
    }
    return false;
  }

  function bindEvents() {
    dom.searchInput.addEventListener('input', (event) => {
      state.filters.query = event.target.value;
      renderCatalog();
    });

    dom.pricingFilters.addEventListener('click', (event) => {
      const btn = event.target.closest('.seg-btn');
      if (!btn) return;
      state.filters.pricing = btn.getAttribute('data-pricing') || 'all';
      updateSegmentedState(dom.pricingFilters, 'data-pricing', state.filters.pricing);
      renderCatalog();
    });

    dom.platformFilters.addEventListener('click', (event) => {
      const btn = event.target.closest('.seg-btn');
      if (!btn) return;
      state.filters.platform = btn.getAttribute('data-platform') || 'all';
      updateSegmentedState(dom.platformFilters, 'data-platform', state.filters.platform);
      renderCatalog();
    });

    dom.headerContactBtn.addEventListener('click', () => openContactModal(null));

    dom.appGrid.addEventListener('click', (event) => {
      if (handleActionClick(event)) return;
      if (event.target.closest('a, button')) return;
      const card = event.target.closest('.app-card');
      if (card) {
        openDetailsModal(card.getAttribute('data-app-id'));
      }
    });

    dom.detailsModal.addEventListener('click', (event) => {
      if (event.target === dom.detailsModal) {
        closeDialog(dom.detailsModal);
        return;
      }
      handleActionClick(event);
    });

    dom.contactModal.addEventListener('click', (event) => {
      if (event.target === dom.contactModal) {
        closeDialog(dom.contactModal);
        return;
      }
      handleActionClick(event);
    });

    dom.footerLinks.addEventListener('click', (event) => {
      handleActionClick(event);
    });

    dom.detailsModal.addEventListener('close', () => {
      stopModalMedia(dom.detailsModal);
    });

    dom.detailsCloseBtn.addEventListener('click', () => closeDialog(dom.detailsModal));
    dom.contactCloseBtn.addEventListener('click', () => closeDialog(dom.contactModal));
  }

  async function loadManifest() {
    dom.catalogState.hidden = false;
    dom.catalogState.className = 'catalog-state';
    dom.catalogState.innerHTML = `
      <p class="state-title">Loading registry</p>
      <p class="state-body">Fetching catalog manifest from <code>./data.json</code>.</p>
    `;

    try {
      const response = await fetch('./data.json', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} while loading ./data.json.`);
      }
      const raw = await response.json();
      state.data = validateData(raw);
      renderBrandAndChrome();
      renderCatalog();
    } catch (error) {
      renderErrorState(error instanceof Error ? error.message : 'Invalid catalog manifest.');
    }
  }

  bindEvents();
  loadManifest();
}
