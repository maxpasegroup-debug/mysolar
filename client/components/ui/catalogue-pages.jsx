import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, ModalBody, ModalFooter, ModalHeader } from "@heroui/react";
import { motion, useReducedMotion } from "framer-motion";
import { CataloguePagination } from "./catalogue-pagination.jsx";
import { CatalogueProductCard } from "./catalogue-product-card.jsx";
import { LoadingSkeleton } from "./loading-skeleton.jsx";
import { scrollWorkspaceTo } from "./workspace-scroll.js";

export function CataloguePages({initialData, initialPage = 1, modal = false, onPageLoaded}) {
  const pageSize = modal ? 20 : 8;
  const t = window.CustomerLocale.text;
  const number = new Intl.NumberFormat(document.documentElement.lang || "en");
  const reduced = useReducedMotion();
  const [data, setData] = useState(initialData);
  const [page, setPage] = useState(initialData?.page ?? initialPage);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const previousPage = useRef(initialData?.page ?? initialPage);
  const scrollBody = useRef(null);
  const heading = useRef(null);
  const pager = useRef(null);

  useEffect(() => {
    if (page === data?.page) return;
    let current = true;
    window.Account.api(
      "/public/products?kind=product&pageSize=" + pageSize + "&page=" + page,
    )
      .then((next) => {
        if (!current) return;
        const last = Math.max(1, Math.ceil(next.total / next.pageSize));
        if (page > last) {
          setPage(last);
          return;
        }
        setData(next);
        onPageLoaded(next);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [page, data?.page, pageSize, attempt, onPageLoaded]);

  const direction = (data?.page ?? page) >= previousPage.current ? 1 : -1;
  useLayoutEffect(() => {
    if (!data || data.page === previousPage.current) return;
    previousPage.current = data.page;
    if (modal) {
      scrollWorkspaceTo(scrollBody.current, 0);
    } else if (pager.current?.contains(document.activeElement)) {
      heading.current?.focus({preventScroll: true});
      const offset = Math.max(0, document.querySelector(".cd-header")?.getBoundingClientRect().bottom || 0) + 12;
      const top = heading.current.getBoundingClientRect().top;
      if (top < offset) scrollWorkspaceTo(document.scrollingElement, window.scrollY + top - offset);
    }
  }, [data, modal]);

  function selectPage(next) {
    setError(false);
    setPage(next);
  }
  const pending = !error && page !== data?.page;
  const pendingCount = data
    ? Math.max(1, Math.min(pageSize, data.total - (page - 1) * pageSize))
    : pageSize;
  const count = data && (
    <small className="cd-catalogue-count">{number.format(data.total)}</small>
  );
  const content = (
    <>
      {error && (
        <div role="alert">
          <p>{t("Products could not be loaded.")}</p>
          <Button
            onPress={() => {
              setError(false);
              setAttempt((n) => n + 1);
            }}
          >
            {t("Try again")}
          </Button>
        </div>
      )}
      {pending && (
        <LoadingSkeleton
          kind="product"
          count={pendingCount}
          label={t("Loading published products…")}
        />
      )}
      {!pending &&
        data &&
        (data.items.length ? (
          <motion.ul
            key={data.page}
            className="cd-catalogue-rows"
            initial={
              reduced || data.page === previousPage.current
                ? false
                : { opacity: 0.6, y: 8 * direction }
            }
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduced ? 0 : 0.22,
              ease: [0.22, 0.75, 0.25, 1],
            }}
          >
            {data.items.map((product) => (
              <li key={product.id}>
                <CatalogueProductCard
                  product={product}
                  category={data.categories?.find(
                    (category) => category.id === product.category_id,
                  )}
                  linkClass={modal ? "cd-dialog-product" : "cd-catalogue-item"}
                />
              </li>
            ))}
          </motion.ul>
        ) : (
          <p>{t("No published products are available yet.")}</p>
        ))}
    </>
  );
  const pagination = data && data.total > data.pageSize && (
    <CataloguePagination
      page={page}
      rangePage={data.page}
      pageSize={data.pageSize}
      total={data.total}
      onChange={selectPage}
    />
  );
  if (!modal) {
    return <div className="cd-catalogue-list">
      <h3 ref={heading} tabIndex={-1}>{t("Solar Products")} {count}</h3>
      <div aria-busy={pending}>{content}</div>
      {pagination && <div ref={pager}>{pagination}</div>}
    </div>;
  }
  return (
    <>
      <ModalHeader>
        {t("Solar Products")}
        {count}
      </ModalHeader>
      <ModalBody
        ref={scrollBody}
        className="cd-dialog-products"
        aria-busy={pending}
      >
        {content}
      </ModalBody>
      {pagination && (
        <ModalFooter className="cd-dialog-pager">{pagination}</ModalFooter>
      )}
    </>
  );
}
