export const tok = "pico.token";
export async function api(op, data = {}) {
  const res = await fetch("/api/" + op, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + localStorage[tok],
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (res.status === 401) {
    localStorage.removeItem(tok);
    location.reload();
  }
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
export function upload(f, sticker = false) {
  if (!f?.size || f.size > 8388608) throw Error("文件上限 8 MiB");
  return new Promise((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () =>
      api("upload", {
        name: f.name,
        sticker,
        data: reader.result.split(",")[1],
      }).then(ok, fail);
    reader.onerror = fail;
    reader.readAsDataURL(f);
  });
}
