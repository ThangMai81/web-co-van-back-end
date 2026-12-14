// Mẫu tìm kiếm an toàn cho $regex của MongoDB:
// - chỉ nhận chuỗi, cắt 100 ký tự, escape ký tự đặc biệt (trước đây "(" làm API trả 500, ".*" khớp tất cả);
// - không phân biệt dấu tiếng Việt: "khai van" khớp "Khai Vấn", "dinh vi" khớp "Định Vị".
const VARIANTS = {
  a: "aàáạảãâầấậẩẫăằắặẳẵ",
  e: "eèéẹẻẽêềếệểễ",
  i: "iìíịỉĩ",
  o: "oòóọỏõôồốộổỗơờớợởỡ",
  u: "uùúụủũưừứựửữ",
  y: "yỳýỵỷỹ",
  d: "dđ",
};

function stripDiacritics(value) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d");
}

/** Trả về chuỗi pattern (dùng với $options: "i"), hoặc null nếu không có gì để tìm. */
function accentInsensitivePattern(input, maxLength = 100) {
  if (typeof input !== "string") return null;
  const base = stripDiacritics(input.normalize("NFC").trim().toLowerCase()).slice(0, maxLength).trim();
  if (!base) return null;
  return base
    .split(/\s+/)
    .map((word) =>
      [...word]
        .map((ch) => {
          const variants = VARIANTS[ch];
          if (variants) return `[${variants}${variants.toUpperCase()}]`;
          return ch.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
        })
        .join(""),
    )
    .join("\\s+");
}

module.exports = { accentInsensitivePattern, stripDiacritics };
