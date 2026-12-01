(function () {
  "use strict";

  const slots = [
    ["home", "首页"],
    ["offers", "活动列表"],
    ["profile", "个人中心"]
  ];
  const examples = [
    { id: "demo-01", name: "rs", images: { home: "rs", offers: "rs", profile: "rs" } },
    { id: "demo-02", name: "cm8", images: { home: "cm8", offers: "cm8", profile: "cm8" } },
    { id: "demo-03", name: "cm7", images: { home: "cm7", offers: "cm7", profile: "cm7" } }
  ];
  const storeName = "skins";
  const formats = ["image/jpeg", "image/png", "image/webp"];

  function loadStorage() {
    return new Promise((resolve, reject) => {
      const request = window.indexedDB.open("admin-skin-management", 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(storeName, { keyPath: "id" });
        examples.forEach((skin) => store.add(skin));
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const read = db.transaction(storeName).objectStore(storeName).getAll();
          read.onsuccess = () => resolve({ db, skins: read.result });
          read.onerror = () => { db.close(); reject(read.error); };
        } catch (error) {
          db.close();
          reject(error);
        }
      };
    });
  }

  function saveChange(db, skin, deleting) {
    if (!db) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      const store = transaction.objectStore(storeName);
      if (deleting) store.delete(skin.id);
      else store.put(skin);
    });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(className, text, label) {
    const node = element("button", className, text);
    node.type = "button";
    if (label) node.setAttribute("aria-label", label);
    return node;
  }

  function message(node, text = "") {
    node.textContent = text;
    node.hidden = !text;
  }

  async function init() {
    const root = document.getElementById("skin-management");
    if (!root) return;
    const ui = Object.fromEntries([
      "add", "rows", "status", "storage-notice", "editor", "editor-title", "editor-form",
      "editor-fields", "name", "image-grid", "editor-error", "save", "delete", "delete-form",
      "delete-message", "delete-error", "preview", "preview-title", "preview-stage"
    ].map((id) => [id, root.querySelector("#sm-" + id)]));
    if (Object.values(ui).some((node) => !node)) return;

    let db;
    let skins;
    let draft;
    let deleting;
    const objectUrls = new Map();

    function buildImage(slot, source, alt = "") {
      const img = element("img");
      img.alt = alt;
      if (source instanceof Blob) {
        if (!objectUrls.has(source)) objectUrls.set(source, URL.createObjectURL(source));
        img.src = objectUrls.get(source);
      } else {
        img.dataset.tone = source;
        img.src = "custom/assets/skin-management/" + slot + ".svg";
      }
      return img;
    }

    function clearUnusedUrls() {
      const used = new Set(skins.flatMap((skin) => Object.values(skin.images)));
      if (draft && ui.editor.open) Object.values(draft.images).forEach((image) => used.add(image));
      for (const [image, url] of objectUrls) {
        if (used.has(image)) continue;
        URL.revokeObjectURL(url);
        objectUrls.delete(image);
      }
    }

    function showPreview(slot, label, source, name) {
      const title = (name ? name + " · " : "") + label;
      ui["preview-title"].textContent = title;
      ui["preview-stage"].replaceChildren(buildImage(slot, source, title + "预览图"));
      ui.preview.showModal();
    }

    function renderRows() {
      if (!skins.length) {
        const row = element("tr");
        const cell = element("td", "sm-empty", "暂无皮肤，点击「新增皮肤」添加。");
        cell.colSpan = 3;
        row.append(cell);
        ui.rows.replaceChildren(row);
        return;
      }
      ui.rows.replaceChildren(...skins.map((skin) => {
        const row = element("tr");
        row.dataset.skinId = skin.id;
        const name = element("td", "sm-row-name", skin.name);
        const images = element("td");
        const gallery = element("div", "sm-gallery");
        for (const [slot, label] of slots) {
          const source = skin.images[slot];
          const thumb = source
            ? button("sm-thumb", "", "放大" + skin.name + "的" + label + "预览图")
            : element("span", "sm-missing");
          const frame = element("span", "sm-thumb-frame", source ? "" : "未上传");
          if (source) {
            frame.append(buildImage(slot, source));
            thumb.addEventListener("click", () => showPreview(slot, label, source, skin.name));
          }
          thumb.append(frame, element("span", "", label));
          gallery.append(thumb);
        }
        images.append(gallery);
        const operations = element("td");
        const actions = element("div", "sm-row-actions");
        const edit = button("sm-text-button", "编辑", "编辑" + skin.name);
        const remove = button("sm-text-button sm-destructive", "删除", "删除" + skin.name);
        edit.dataset.edit = "";
        edit.addEventListener("click", () => openEditor(skin));
        remove.addEventListener("click", () => openDelete(skin));
        actions.append(edit, remove);
        operations.append(actions);
        row.append(name, images, operations);
        return row;
      }));
    }

    function editorError(text, nameInvalid = false) {
      if (nameInvalid) {
        ui.name.setAttribute("aria-describedby", "sm-editor-error");
        ui.name.setAttribute("aria-invalid", "true");
      } else {
        ui.name.removeAttribute("aria-describedby");
        ui.name.removeAttribute("aria-invalid");
      }
      message(ui["editor-error"], text);
    }

    function buildSlot(slot, label, editing) {
      const card = element("div", "sm-slot");
      const thumbnail = button("sm-slot-image", "", "放大" + label + "预览图");
      const pick = button("sm-text-button");
      const remove = button("sm-text-button sm-destructive", "移除", "移除" + label + "预览图");
      const file = element("input");
      file.type = "file";
      file.hidden = true;
      file.accept = formats.join(",");
      const actions = element("div", "sm-slot-actions");
      actions.append(pick, remove);
      card.append(element("strong", "sm-slot-title", label), thumbnail, actions, file);

      function refresh() {
        const source = editing.images[slot];
        const reading = editing.pending.has(slot);
        thumbnail.replaceChildren(source ? buildImage(slot, source) : element("span", "", "未上传"));
        thumbnail.disabled = !source;
        pick.textContent = reading ? "读取中…" : source ? "替换" : "上传";
        pick.setAttribute("aria-label", pick.textContent + label + "预览图");
        pick.disabled = reading;
        remove.hidden = !source;
        remove.disabled = reading;
      }

      thumbnail.addEventListener("click", () => showPreview(slot, label, editing.images[slot], ui.name.value.trim()));
      pick.addEventListener("click", () => file.click());
      remove.addEventListener("click", () => {
        delete editing.images[slot];
        editorError();
        refresh();
        clearUnusedUrls();
        pick.focus();
      });
      file.addEventListener("change", async () => {
        const image = file.files[0];
        file.value = "";
        if (!image) return;
        if (!formats.includes(image.type)) {
          editorError(label + "预览图只支持 JPG、PNG、WebP 格式。");
          return;
        }
        if (image.size > 5 * 1024 * 1024) {
          editorError(label + "预览图不能超过 5 MB。");
          return;
        }
        editorError();
        editing.pending.add(slot);
        ui.save.disabled = true;
        refresh();
        const url = URL.createObjectURL(image);
        try {
          const sample = new Image();
          sample.src = url;
          await sample.decode();
          if (draft === editing && ui.editor.open) editing.images[slot] = image;
        } catch {
          if (draft === editing && ui.editor.open) editorError(label + "预览图无法读取，请重新选择。");
        } finally {
          URL.revokeObjectURL(url);
          editing.pending.delete(slot);
          if (draft === editing && ui.editor.open) {
            refresh();
            clearUnusedUrls();
            ui.save.disabled = editing.pending.size > 0;
            if (document.activeElement === document.body) pick.focus();
          }
        }
      });
      refresh();
      return card;
    }

    function openEditor(skin) {
      draft = { id: skin?.id, images: { ...skin?.images }, pending: new Set() };
      ui["editor-title"].textContent = skin ? "编辑皮肤" : "新增皮肤";
      ui.name.value = skin?.name || "";
      ui.save.disabled = false;
      editorError();
      ui["image-grid"].replaceChildren(...slots.map(([slot, label]) => buildSlot(slot, label, draft)));
      ui.editor.showModal();
      ui.name.focus();
    }

    function openDelete(skin) {
      deleting = skin;
      ui["delete-message"].textContent = "确定删除「" + skin.name + "」及其预览图吗？";
      message(ui["delete-error"]);
      ui.delete.showModal();
    }

    function setBusy(dialog, busy) {
      dialog.toggleAttribute("data-busy", busy);
      dialog.querySelectorAll("[data-close], button[type=submit]").forEach((node) => { node.disabled = busy; });
    }

    function focusRow(id) {
      const row = Array.from(ui.rows.rows).find((entry) => entry.dataset.skinId === id);
      (row?.querySelector("[data-edit]") || ui.add).focus();
    }

    for (const dialog of [ui.editor, ui.delete, ui.preview]) {
      dialog.querySelectorAll("[data-close]").forEach((node) => node.addEventListener("click", () => dialog.close()));
      dialog.addEventListener("cancel", (event) => {
        if (dialog.hasAttribute("data-busy")) event.preventDefault();
      });
    }
    ui.editor.addEventListener("close", () => {
      if (ui.editor.open) return;
      draft = null;
      ui["image-grid"].replaceChildren();
      clearUnusedUrls();
    });
    ui.preview.addEventListener("close", () => {
      if (!ui.preview.open) ui["preview-stage"].replaceChildren();
    });
    ui.name.addEventListener("input", () => {
      if (ui.name.hasAttribute("aria-invalid")) editorError();
    });
    ui.add.addEventListener("click", () => openEditor());

    ui["editor-form"].addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!draft || draft.pending.size || ui.editor.hasAttribute("data-busy")) return;
      const name = ui.name.value.trim();
      let error;
      if (!name || name.length > 30) error = "请输入 1 至 30 个字符的皮肤名称。";
      else if (skins.some((skin) => skin.id !== draft.id && skin.name.toLowerCase() === name.toLowerCase())) {
        error = "皮肤名称已存在，请使用其他名称。";
      }
      if (error) {
        editorError(error, true);
        ui.name.focus();
        return;
      }

      const editing = Boolean(draft.id);
      const skin = { id: draft.id || "skin-" + Date.now() + "-" + Math.random().toString(36).slice(2), name, images: draft.images };
      setBusy(ui.editor, true);
      ui["editor-fields"].disabled = true;
      editorError();
      try {
        await saveChange(db, skin, false);
      } catch {
        editorError("保存失败，请检查浏览器存储空间后重试。");
        return;
      } finally {
        ui["editor-fields"].disabled = false;
        setBusy(ui.editor, false);
      }
      if (editing) skins = skins.map((entry) => entry.id === skin.id ? skin : entry);
      else skins.push(skin);
      ui.editor.close();
      renderRows();
      focusRow(skin.id);
      ui.status.textContent = (editing ? "已保存皮肤「" : "已新增皮肤「") + name + "」。";
    });

    ui["delete-form"].addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!deleting || ui.delete.hasAttribute("data-busy")) return;
      const skin = deleting;
      const index = skins.indexOf(skin);
      message(ui["delete-error"]);
      setBusy(ui.delete, true);
      try {
        await saveChange(db, skin, true);
      } catch {
        message(ui["delete-error"], "删除失败，请重试。");
        return;
      } finally {
        setBusy(ui.delete, false);
      }
      skins = skins.filter((entry) => entry.id !== skin.id);
      deleting = null;
      ui.delete.close();
      renderRows();
      clearUnusedUrls();
      focusRow((skins[index] || skins[index - 1])?.id);
      ui.status.textContent = "已删除皮肤「" + skin.name + "」。";
    });

    try {
      ({ db, skins } = await loadStorage());
    } catch {
      skins = examples.slice();
      message(ui["storage-notice"], "浏览器未开放本地存储，修改仅在本次打开时有效。");
    }
    renderRows();
    ui.add.disabled = false;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
