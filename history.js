let historyUrls = [];
async function showHistory() {
  const box = document.getElementById('history'), msg = document.getElementById('histMsg');
  try {
    const list = await historyList();
    historyUrls.forEach(URL.revokeObjectURL); historyUrls = [];
    box.replaceChildren(...list.map(v => {
      const url = URL.createObjectURL(v.blob); historyUrls.push(url);
      const card = document.createElement('div'); card.className = 'card';
      const video = document.createElement('video'); video.src = url; video.controls = video.playsInline = true;
      const info = document.createElement('p');
      const hours = Math.max(1, Math.ceil((v.id + DAY_MS - Date.now()) / 3600000));
      info.textContent = `${new Date(v.id).toLocaleString()} · deletes within ${hours} h`;
      const dl = document.createElement('a'); dl.className = 'btn'; dl.textContent = 'Download';
      dl.href = url; dl.download = `video-${v.id}.${v.blob.type.includes('mp4') ? 'mp4' : 'webm'}`;
      const del = document.createElement('button'); del.className = 'full'; del.textContent = 'Delete';
      del.onclick = async () => { if (confirm('Delete this video?')) { await historyDelete(v.id); showHistory(); } };
      card.append(video, info, dl, del);
      return card;
    }));
    msg.textContent = list.length ? '' : 'No videos yet.';
  } catch { msg.textContent = 'History is not available in this browser. Download videos right after making them.'; }
}
showHistory();
setInterval(() => { if ([...document.querySelectorAll('#history video')].every(v => v.paused)) showHistory(); }, 600000);
