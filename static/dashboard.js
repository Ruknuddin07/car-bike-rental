'use strict';
const days = document.querySelector('#days');
if (days) {
  const inr = new Intl.NumberFormat('en-IN');
  const update = () => {
    for (const total of document.querySelectorAll('[data-rate]')) {
      const form = total.closest('form');
      form.querySelector('button').disabled = !days.validity.valid;
      form.elements.days.value = days.value;
      total.textContent = days.validity.valid
        ? '₹' + inr.format(days.valueAsNumber * total.dataset.rate) + ' total'
        : 'Choose 1–30 days';
    }
  };
  days.addEventListener('input', update);
  window.addEventListener('pageshow', update);
}
for (const form of document.querySelectorAll('form[action^="/delete/"]')) {
  form.addEventListener('submit', event => {
    if (!confirm('Remove this listing and its photo?')) event.preventDefault();
  });
}
