import { Pagination } from "@heroui/react";

export function CataloguePagination({
  page,
  rangePage = page,
  pageSize,
  total,
  onChange,
  label: navLabel,
}) {
  const t = window.CustomerLocale.text;
  const number = new Intl.NumberFormat(document.documentElement.lang || "en");
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  function label(item) {
    if (item === "prev") return t("Previous");
    if (item === "next") return t("Next");
    if (item === "dots") return "…";
    return t("Page") + " " + number.format(item);
  }
  return (
    <div className="cd-product-pager">
      <span role="status" tabIndex={-1}>
        {number.format((rangePage - 1) * pageSize + 1)}–
        {number.format(Math.min(total, rangePage * pageSize))} /{" "}
        {number.format(total)}
      </span>
      <Pagination
        aria-label={navLabel || t("Solar Products")}
        showControls
        boundaries={1}
        siblings={0}
        size="sm"
        radius="full"
        disableCursorAnimation
        total={pages}
        page={page}
        onChange={onChange}
        getItemAriaLabel={label}
        classNames={{
          wrapper: "cd-page-list",
          item: "cd-page-item",
          prev: "cd-page-control",
          next: "cd-page-control",
          cursor: "cd-page-cursor",
        }}
      />
    </div>
  );
}
