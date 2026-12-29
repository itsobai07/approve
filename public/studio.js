// Small comforts for the studio. Every form works without them.
for (const button of document.querySelectorAll('.copy')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(button.dataset.link);
    const before = button.textContent;
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = before; }, 1600);
  });
}
for (const input of document.querySelectorAll('input[type=file]')) {
  const label = input.closest('label').querySelector('span');
  const before = label.textContent;
  input.addEventListener('change', () => {
    const [file] = input.files;
    const large = file && file.size > 25 * 1024 * 1024;
    input.setCustomValidity(large ? 'This file is larger than 25 MB.' : '');
    label.textContent = file ? `${file.name}, ${(file.size / 1048576).toFixed(1)} MB${large ? '. The limit is 25 MB.' : ''}` : before;
  });
}
for (const form of document.querySelectorAll('form[enctype]')) form.addEventListener('submit', () => { form.querySelector('.yes').textContent = 'Sending…'; });
