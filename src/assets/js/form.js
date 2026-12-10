// Форма заявки на подключение.
// Если в data-endpoint указан URL, заявка уходит POST-запросом (JSON).
// Если пусто, открывается письмо на data-mailto с заполненными полями (работает без бэкенда).
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('apply-form');
  if (!form) return;

  const status = form.querySelector('.form__status');
  const buttons = Array.from(form.querySelectorAll('button[type="submit"]'));
  const group = form.querySelector('.field--group');
  const channels = Array.from(form.querySelectorAll('input[name="channel"]'));
  const contactInput = form.querySelector('input[name="contact"]');

  // Блок «Другое»: чекбокс + поле для своего варианта
  const otherCheck = document.getElementById('channel-other');
  const otherWrap = document.getElementById('channel-other-wrap');
  const otherInput = document.getElementById('channel-other-text');

  const isPhoneContact = (value) => /\d/.test(value);

  const getLabels = (contact) => ({
    name: 'Имя',
    shop: 'Магазин или сервис',
    city: 'Город',
    contact: isPhoneContact(contact) ? 'Телефон' : 'Telegram',
    volume: 'Запросов на подбор в день',
    channel: 'Где общаетесь с клиентами',
    pack: 'Интересующий пакет'
  });

  // Предвыбор пакета по ссылке /contacts/?pack=extended#apply
  const packSelect = form.querySelector('select[name="pack"]');
  if (packSelect) {
    const wanted = new URLSearchParams(window.location.search).get('pack');
    const option = wanted && Array.from(packSelect.options).find((o) => o.dataset.id === wanted);
    if (option) packSelect.value = option.value;
    const mobileQuery = window.matchMedia('(max-width: 640px)');
    Array.from(packSelect.options).forEach((o) => {
      if (o.dataset.mobileLabel) o.dataset.fullLabel = o.text;
    });
    const syncPackTitle = () => {
      const selected = packSelect.options[packSelect.selectedIndex];
      packSelect.title = selected.dataset.fullLabel || selected.text;
      Array.from(packSelect.options).forEach((o) => {
        if (o.dataset.mobileLabel) o.text = mobileQuery.matches ? o.dataset.mobileLabel : o.dataset.fullLabel;
      });
    };
    syncPackTitle();
    packSelect.addEventListener('change', syncPackTitle);
    mobileQuery.addEventListener('change', syncPackTitle);
  }

  const say = (msg, ok, highlight = '') => {
    status.replaceChildren();
    if (highlight && msg.includes(highlight)) {
      const parts = msg.split(highlight);
      status.append(document.createTextNode(parts[0]));
      const strong = document.createElement('strong');
      strong.textContent = highlight;
      status.append(strong, document.createTextNode(parts.slice(1).join(highlight)));
    } else {
      status.textContent = msg;
    }
    status.className = 'form__status ' + (ok ? 'is-ok' : 'is-error');
  };

  const syncChannels = () => {
    if (channels.length) channels[0].setCustomValidity('');
    if (group) group.classList.remove('is-invalid');
  };

  const formatPhone = (digits) => {
    const national = digits.slice(1, 11);
    let formatted = '+7';
    if (national.length > 0) formatted += '-' + national.slice(0, 3);
    if (national.length > 3) formatted += '-' + national.slice(3, 6);
    if (national.length > 6) formatted += '-' + national.slice(6, 8);
    if (national.length > 8) formatted += '-' + national.slice(8, 10);
    return formatted;
  };

  const syncContact = () => {
    if (!contactInput) return;
    const value = contactInput.value.trim();
    const valid = value.length > 0;
    contactInput.setCustomValidity(valid ? '' : 'Укажите телефон или Telegram');
    contactInput.classList.toggle('is-invalid', value.length > 0 && !valid);
  };

  const syncOther = (focus = false) => {
    if (!otherCheck || !otherWrap || !otherInput) return;
    const on = otherCheck.checked;
    otherWrap.hidden = !on;
    otherInput.required = on;
    otherCheck.setAttribute('aria-expanded', String(on));
    if (on) {
      otherInput.setCustomValidity(otherInput.value.trim() ? '' : 'Опишите, где вы общаетесь с клиентами');
      if (focus) otherInput.focus();
    } else {
      otherInput.value = '';
      otherInput.setCustomValidity('');
    }
  };

  channels.forEach((c) => c.addEventListener('change', syncChannels));
  if (contactInput) {
    contactInput.addEventListener('input', () => {
      const value = contactInput.value;
      const numberPart = value.replace(/[\s()+-]/g, '');
      const mobile = /^9\d{0,10}$/.test(numberPart) || /^8\d{0,10}$/.test(numberPart) || /^\+?79\d{0,9}$/.test(numberPart);
      if (mobile && /^9\d{0,10}$/.test(numberPart)) {
        contactInput.value = formatPhone('7' + numberPart);
      } else if (mobile && /^8\d{0,10}$/.test(numberPart)) {
        contactInput.value = formatPhone('7' + numberPart.slice(1));
      } else if (mobile && /^\+?79\d{0,9}$/.test(numberPart)) {
        contactInput.value = formatPhone(numberPart.replace(/^\+/, ''));
      }
      syncContact();
    });
    contactInput.addEventListener('blur', syncContact);
  }
  if (otherCheck && otherInput) {
    otherCheck.addEventListener('change', () => syncOther(true));
    otherInput.addEventListener('input', () => syncOther());
  }
  syncChannels();
  syncContact();
  syncOther();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    const method = btn && btn.dataset.submitMethod ? btn.dataset.submitMethod : 'email';
    const telegramWindow = method === 'telegram'
      ? window.open('https://t.me/VinScan_support', '_blank')
      : null;
    form.classList.add('was-validated');
    syncChannels();
    syncOther();

    if (!form.checkValidity()) {
      if (telegramWindow && !telegramWindow.closed) telegramWindow.close();
      form.reportValidity();
      say('Заполните обязательные поля и подтвердите согласие и условия оферты.', false);
      return;
    }

    const fd = new FormData(form);
    const data = Object.fromEntries(fd);
    // массив: ["Telegram", "Телефон", "Другое: Авито-чат"]
    data.channel = channels
      .filter((c) => c.checked)
      .map((c) => (c === otherCheck ? 'Другое: ' + otherInput.value.trim() : c.value));
    delete data.channel_other; // текст уже внутри data.channel
    delete data.consent;
    delete data.offer;
    buttons.forEach((button) => { button.disabled = true; });

    try {
      if (method === 'telegram') {
        const labels = getLabels(data.contact);
        const body = Object.keys(labels)
          .map((k) => {
            const value = Array.isArray(data[k]) ? data[k].join(', ') : data[k];
            return labels[k] + ': ' + (value && String(value).trim() ? value : '<не указано>');
          })
          .join('\n');
        let copied = false;
        try {
          await navigator.clipboard.writeText(body);
          copied = true;
        } catch (err) {
          const copyField = document.createElement('textarea');
          copyField.value = body;
          copyField.setAttribute('readonly', '');
          copyField.className = 'visually-hidden';
          document.body.appendChild(copyField);
          copyField.select();
          copied = document.execCommand('copy');
          copyField.remove();
        }
        if (telegramWindow) telegramWindow.location.href = 'https://t.me/VinScan_support';
        say(copied
          ? 'Заявка скопирована. В чате Telegram ВСТАВЬТЕ её в поле сообщения и нажмите «Отправить».'
          : 'Telegram открылся, но скопировать заявку не удалось. Вернитесь к форме, скопируйте данные и вставьте их в поле сообщения.', copied, copied ? 'ВСТАВЬТЕ' : '');
      } else if (form.dataset.endpoint) {
        const res = await fetch(form.dataset.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
        if (!res.ok) throw new Error(String(res.status));
        form.reset();
        form.classList.remove('was-validated');
        syncChannels();
        syncOther(); // reset не шлёт change, поэтому прячем поле вручную
        say('Спасибо! Ответим в течение одного рабочего дня.', true);
      } else {
        const labels = getLabels(data.contact);
        const body = Object.keys(labels)
          .map((k) => {
            const value = Array.isArray(data[k]) ? data[k].join(', ') : data[k];
            return labels[k] + ': ' + (value && String(value).trim() ? value : '<не указано>');
          })
          .join('\n');
        window.location.href = 'mailto:' + form.dataset.mailto +
          '?subject=' + encodeURIComponent('Заявка на подключение Vin-Scan') +
          '&body=' + encodeURIComponent(body);
        say('Открыли письмо с вашими данными. Если почта не открылась, напишите на ' + form.dataset.mailto + '.', true);
      }
      if (window.ym) window.ym(113576256, 'reachGoal', 'pilot_form_submit', { pack: data.pack || '' });
    } catch (err) {
      say('Не удалось отправить заявку. Напишите нам на почту или в Telegram.', false);
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  });
});
