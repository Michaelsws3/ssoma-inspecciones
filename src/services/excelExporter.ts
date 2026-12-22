import JSZip from 'jszip';
import type { AppConfig, Inspection, InspectionTypeKey, StoredImage } from '../types/inspection';
import { dataUrlToUint8Array } from '../utils/image';
import { getCustomTemplate } from './db';

const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const NS_CT = 'http://schemas.openxmlformats.org/package/2006/content-types';

const EMU_PER_PX = 9525;

// Mapeo exacto de las 6 casillas de verificación en la plantilla:
// ctrlProp1..6.xml y vmlDrawing1.vml (en orden 1..6)
const CHECKBOX_MAP: { ctrlIndex: number; key: InspectionTypeKey }[] = [
  { ctrlIndex: 1, key: 'otros' },
  { ctrlIndex: 2, key: 'no_planeada' },
  { ctrlIndex: 3, key: 'gerencial' },
  { ctrlIndex: 4, key: 'planeada' },
  { ctrlIndex: 5, key: 'csso' },
  { ctrlIndex: 6, key: 'agenda_lider' },
];

function formatDateEs(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function parseCellRef(ref: string): { col: string; row: number } {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) throw new Error(`Referencia de celda inválida: ${ref}`);
  return { col: m[1], row: Number(m[2]) };
}

function shiftRangeRef(ref: string, fromRow: number, delta: number): string {
  const parts = ref.split(':');
  const shifted = parts.map((p) => {
    const { col, row } = parseCellRef(p);
    return row >= fromRow ? `${col}${row + delta}` : p;
  });
  return shifted.join(':');
}

function setInlineStringCell(
  doc: XMLDocument,
  rowEl: Element,
  cellRef: string,
  value: string,
  defaultStyle?: string
) {
  const cells = Array.from(rowEl.getElementsByTagNameNS(NS_MAIN, 'c'));
  let cell = cells.find((c) => c.getAttribute('r') === cellRef);

  if (!cell) {
    cell = doc.createElementNS(NS_MAIN, 'c');
    cell.setAttribute('r', cellRef);
    if (defaultStyle) cell.setAttribute('s', defaultStyle);
    rowEl.appendChild(cell);
  }

  // Limpiar hijos anteriores (v, f, is)
  while (cell.firstChild) {
    cell.removeChild(cell.firstChild);
  }

  if (value === '') {
    cell.removeAttribute('t');
    return;
  }

  cell.setAttribute('t', 'inlineStr');
  const isEl = doc.createElementNS(NS_MAIN, 'is');
  const tEl = doc.createElementNS(NS_MAIN, 't');
  if (/^\s|\s$/.test(value)) {
    tEl.setAttribute('xml:space', 'preserve');
  }
  tEl.textContent = value;
  isEl.appendChild(tEl);
  cell.appendChild(isEl);
}

function findOrCreateRow(doc: XMLDocument, sheetData: Element, rowNum: number): Element {
  const rows = Array.from(sheetData.getElementsByTagNameNS(NS_MAIN, 'row'));
  const existing = rows.find((r) => Number(r.getAttribute('r')) === rowNum);
  if (existing) return existing;

  const newRow = doc.createElementNS(NS_MAIN, 'row');
  newRow.setAttribute('r', String(rowNum));
  const nextRow = rows.find((r) => Number(r.getAttribute('r')) > rowNum);
  if (nextRow) {
    sheetData.insertBefore(newRow, nextRow);
  } else {
    sheetData.appendChild(newRow);
  }
  return newRow;
}

function cloneRowWithNumber(templateRow: Element, newRowNum: number): Element {
  const cloned = templateRow.cloneNode(true) as Element;
  cloned.setAttribute('r', String(newRowNum));
  const cells = Array.from(cloned.getElementsByTagNameNS(NS_MAIN, 'c'));
  for (const c of cells) {
    const oldRef = c.getAttribute('r') || '';
    const { col } = parseCellRef(oldRef);
    c.setAttribute('r', `${col}${newRowNum}`);
    // Limpiar contenido previo del clon
    while (c.firstChild) {
      c.removeChild(c.firstChild);
    }
    c.removeAttribute('t');
  }
  return cloned;
}

function shiftRows(sheetData: Element, fromRow: number, delta: number) {
  if (delta === 0) return;
  const rows = Array.from(sheetData.getElementsByTagNameNS(NS_MAIN, 'row'));
  const indices =
    delta > 0
      ? rows.map((_, i) => rows.length - 1 - i)
      : rows.map((_, i) => i);

  for (const i of indices) {
    const rowEl = rows[i];
    const r = Number(rowEl.getAttribute('r'));
    if (r >= fromRow) {
      const newR = r + delta;
      rowEl.setAttribute('r', String(newR));
      const cells = Array.from(rowEl.getElementsByTagNameNS(NS_MAIN, 'c'));
      for (const c of cells) {
        const ref = c.getAttribute('r');
        if (ref) {
          const { col } = parseCellRef(ref);
          c.setAttribute('r', `${col}${newR}`);
        }
      }
    }
  }
}

function ensureContentTypeExtension(ctDoc: XMLDocument, ext: string, contentType: string) {
  const typesEl = ctDoc.documentElement;
  const defaults = Array.from(typesEl.getElementsByTagNameNS(NS_CT, 'Default'));
  const exists = defaults.some(
    (d) => (d.getAttribute('Extension') || '').toLowerCase() === ext.toLowerCase()
  );
  if (!exists) {
    const def = ctDoc.createElementNS(NS_CT, 'Default');
    def.setAttribute('Extension', ext);
    def.setAttribute('ContentType', contentType);
    typesEl.appendChild(def);
  }
}

function addOneCellImageAnchor(
  drawingDoc: XMLDocument,
  rId: string,
  shapeId: number,
  name: string,
  col0: number,
  row0: number,
  boxWidthPx: number,
  boxHeightPx: number,
  img: StoredImage
) {
  const padPx = 8;
  const availW = Math.max(20, boxWidthPx - padPx * 2);
  const availH = Math.max(20, boxHeightPx - padPx * 2);
  const scale = Math.min(availW / img.width, availH / img.height);
  const drawW = Math.round(img.width * scale);
  const drawH = Math.round(img.height * scale);
  const offX = Math.round(((boxWidthPx - drawW) / 2) * EMU_PER_PX);
  const offY = Math.round(((boxHeightPx - drawH) / 2) * EMU_PER_PX);

  const anchor = drawingDoc.createElementNS(NS_XDR, 'oneCellAnchor');

  const from = drawingDoc.createElementNS(NS_XDR, 'from');
  const colEl = drawingDoc.createElementNS(NS_XDR, 'col');
  colEl.textContent = String(col0);
  const colOffEl = drawingDoc.createElementNS(NS_XDR, 'colOff');
  colOffEl.textContent = String(offX);
  const rowEl = drawingDoc.createElementNS(NS_XDR, 'row');
  rowEl.textContent = String(row0);
  const rowOffEl = drawingDoc.createElementNS(NS_XDR, 'rowOff');
  rowOffEl.textContent = String(offY);
  from.append(colEl, colOffEl, rowEl, rowOffEl);

  const ext = drawingDoc.createElementNS(NS_XDR, 'ext');
  ext.setAttribute('cx', String(drawW * EMU_PER_PX));
  ext.setAttribute('cy', String(drawH * EMU_PER_PX));

  const pic = drawingDoc.createElementNS(NS_XDR, 'pic');
  const nvPicPr = drawingDoc.createElementNS(NS_XDR, 'nvPicPr');
  const cNvPr = drawingDoc.createElementNS(NS_XDR, 'cNvPr');
  cNvPr.setAttribute('id', String(shapeId));
  cNvPr.setAttribute('name', name);
  const cNvPicPr = drawingDoc.createElementNS(NS_XDR, 'cNvPicPr');
  const picLocks = drawingDoc.createElementNS(NS_A, 'picLocks');
  picLocks.setAttribute('noChangeAspect', '1');
  cNvPicPr.appendChild(picLocks);
  nvPicPr.append(cNvPr, cNvPicPr);

  const blipFill = drawingDoc.createElementNS(NS_XDR, 'blipFill');
  const blip = drawingDoc.createElementNS(NS_A, 'blip');
  blip.setAttributeNS(NS_R, 'r:embed', rId);
  const stretch = drawingDoc.createElementNS(NS_A, 'stretch');
  const fillRect = drawingDoc.createElementNS(NS_A, 'fillRect');
  stretch.appendChild(fillRect);
  blipFill.append(blip, stretch);

  const spPr = drawingDoc.createElementNS(NS_XDR, 'spPr');
  const prstGeom = drawingDoc.createElementNS(NS_A, 'prstGeom');
  prstGeom.setAttribute('prst', 'rect');
  const avLst = drawingDoc.createElementNS(NS_A, 'avLst');
  prstGeom.appendChild(avLst);
  spPr.appendChild(prstGeom);

  pic.append(nvPicPr, blipFill, spPr);

  const clientData = drawingDoc.createElementNS(NS_XDR, 'clientData');
  anchor.append(from, ext, pic, clientData);

  drawingDoc.documentElement.appendChild(anchor);
}

export async function loadTemplateBuffer(): Promise<ArrayBuffer> {
  const custom = await getCustomTemplate();
  if (custom?.buffer) {
    return custom.buffer;
  }
  const resp = await fetch('./templates/Reporte_de_observaciones_y_hallazgos.xlsm');
  if (!resp.ok) {
    throw new Error('No se pudo cargar la plantilla Excel predeterminada.');
  }
  return resp.arrayBuffer();
}

export async function exportInspectionToXlsm(
  inspection: Inspection,
  config: AppConfig,
  templateBufferOverride?: ArrayBuffer,
  filenameSuffix?: string
): Promise<{ blob: Blob; filename: string }> {
  const templateBuffer = templateBufferOverride || (await loadTemplateBuffer());
  const zip = await JSZip.loadAsync(templateBuffer);

  const parser = new DOMParser();
  const serializer = new XMLSerializer();

  // 1. Actualizar CheckBoxes (ctrlProp1..6.xml y vmlDrawing1.vml)
  for (const { ctrlIndex, key } of CHECKBOX_MAP) {
    const isChecked = Boolean(inspection.tiposInspeccion[key]);
    const ctrlPath = `xl/ctrlProps/ctrlProp${ctrlIndex}.xml`;
    const ctrlFile = zip.file(ctrlPath);
    if (ctrlFile) {
      let xml = await ctrlFile.async('string');
      if (isChecked) {
        if (!xml.includes('checked="Checked"')) {
          xml = xml.replace('<formControlPr ', '<formControlPr checked="Checked" ');
        }
      } else {
        xml = xml.replace(/\s*checked="Checked"/g, '');
      }
      zip.file(ctrlPath, xml);
    }
  }

  const vmlFile = zip.file('xl/drawings/vmlDrawing1.vml');
  if (vmlFile) {
    let vml = await vmlFile.async('string');
    let shapeIdx = 0;
    vml = vml.replace(/<v:shape\b[\s\S]*?<\/v:shape>/g, (shapeBlock) => {
      const mapping = CHECKBOX_MAP[shapeIdx];
      shapeIdx++;
      if (!mapping) return shapeBlock;
      const isChecked = Boolean(inspection.tiposInspeccion[mapping.key]);
      const cleaned = shapeBlock.replace(/<x:Checked>[\s\S]*?<\/x:Checked>\s*/g, '');
      if (isChecked) {
        return cleaned.replace(
          '<x:ClientData ObjectType="Checkbox">',
          '<x:ClientData ObjectType="Checkbox">\n   <x:Checked>1</x:Checked>'
        );
      }
      return cleaned;
    });
    zip.file('xl/drawings/vmlDrawing1.vml', vml);
  }

  // 2. Parsear sheet1.xml
  const sheet1Xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  const sheetDoc = parser.parseFromString(sheet1Xml, 'application/xml');
  const sheetData = sheetDoc.getElementsByTagNameNS(NS_MAIN, 'sheetData')[0];

  const obsCount = inspection.observaciones.length;
  const obsRowsTotal = Math.max(1, obsCount);
  const deltaObs = obsRowsTotal - 3;

  const mergeCellsEl = sheetDoc.getElementsByTagNameNS(NS_MAIN, 'mergeCells')[0];

  if (deltaObs < 0) {
    // Eliminar filas de observación sobrantes (ej. 16 y 17 si solo hay 1 observación)
    const firstRemove = 15 + obsRowsTotal;
    const rows = Array.from(sheetData.getElementsByTagNameNS(NS_MAIN, 'row'));
    for (const rowEl of rows) {
      const r = Number(rowEl.getAttribute('r'));
      if (r >= firstRemove && r <= 17) {
        sheetData.removeChild(rowEl);
      }
    }

    if (mergeCellsEl) {
      const merges = Array.from(mergeCellsEl.getElementsByTagNameNS(NS_MAIN, 'mergeCell'));
      for (const m of merges) {
        const ref = m.getAttribute('ref');
        if (!ref) continue;
        const startRow = parseCellRef(ref.split(':')[0]).row;
        if (startRow >= firstRemove && startRow <= 17) {
          mergeCellsEl.removeChild(m);
        } else if (startRow >= 18) {
          m.setAttribute('ref', shiftRangeRef(ref, 18, deltaObs));
        }
      }
      mergeCellsEl.setAttribute(
        'count',
        String(mergeCellsEl.getElementsByTagNameNS(NS_MAIN, 'mergeCell').length)
      );
    }

    shiftRows(sheetData, 18, deltaObs);
  } else if (deltaObs > 0) {
    shiftRows(sheetData, 18, deltaObs);

    // Desplazar merges desde fila 18 en adelante
    if (mergeCellsEl) {
      const merges = Array.from(mergeCellsEl.getElementsByTagNameNS(NS_MAIN, 'mergeCell'));
      for (const m of merges) {
        const ref = m.getAttribute('ref');
        if (ref) {
          m.setAttribute('ref', shiftRangeRef(ref, 18, deltaObs));
        }
      }

      // Clonar fila 17 para filas 18..(14 + obsRowsTotal)
      const templateObsRow = Array.from(sheetData.getElementsByTagNameNS(NS_MAIN, 'row')).find(
        (r) => Number(r.getAttribute('r')) === 17
      );
      if (templateObsRow) {
        for (let r = 18; r <= 14 + obsRowsTotal; r++) {
          const cloned = cloneRowWithNumber(templateObsRow, r);
          const nextRow = Array.from(sheetData.getElementsByTagNameNS(NS_MAIN, 'row')).find(
            (el) => Number(el.getAttribute('r')) > r
          );
          if (nextRow) sheetData.insertBefore(cloned, nextRow);
          else sheetData.appendChild(cloned);

          // Agregar merges E{r}:F{r} y N{r}:O{r}
          for (const mergeRef of [`E${r}:F${r}`, `N${r}:O${r}`]) {
            const mc = sheetDoc.createElementNS(NS_MAIN, 'mergeCell');
            mc.setAttribute('ref', mergeRef);
            mergeCellsEl.appendChild(mc);
          }
        }
        mergeCellsEl.setAttribute(
          'count',
          String(mergeCellsEl.getElementsByTagNameNS(NS_MAIN, 'mergeCell').length)
        );
      }
    }
  }

  // Participantes adicionales si hay más de 6 (3 filas x 2 bloques)
  const participantRowsNeeded = Math.max(3, Math.ceil(inspection.participantes.length / 2));
  const extraPartRows = participantRowsNeeded - 3;
  const partStartRow = 21 + deltaObs;
  const lastParticipantRow = partStartRow + participantRowsNeeded - 1;

  if (extraPartRows > 0) {
    const mergeCellsEl = sheetDoc.getElementsByTagNameNS(NS_MAIN, 'mergeCells')[0];
    const templatePartRow = Array.from(sheetData.getElementsByTagNameNS(NS_MAIN, 'row')).find(
      (r) => Number(r.getAttribute('r')) === partStartRow + 1
    );
    if (templatePartRow) {
      for (let i = 0; i < extraPartRows; i++) {
        const r = partStartRow + 3 + i;
        const cloned = cloneRowWithNumber(templatePartRow, r);
        const nextRow = Array.from(sheetData.getElementsByTagNameNS(NS_MAIN, 'row')).find(
          (el) => Number(el.getAttribute('r')) > r
        );
        if (nextRow) sheetData.insertBefore(cloned, nextRow);
        else sheetData.appendChild(cloned);

        if (mergeCellsEl) {
          for (const mergeRef of [`C${r}:E${r}`, `J${r}:K${r}`]) {
            const mc = sheetDoc.createElementNS(NS_MAIN, 'mergeCell');
            mc.setAttribute('ref', mergeRef);
            mergeCellsEl.appendChild(mc);
          }
        }
      }
      if (mergeCellsEl) {
        mergeCellsEl.setAttribute(
          'count',
          String(mergeCellsEl.getElementsByTagNameNS(NS_MAIN, 'mergeCell').length)
        );
      }
    }
  }

  // 3. Escribir datos del empleador, objetivo y cabecera de inspección
  const row8 = findOrCreateRow(sheetDoc, sheetData, 8);
  setInlineStringCell(sheetDoc, row8, 'B8', config.employer.razonSocial);
  setInlineStringCell(sheetDoc, row8, 'E8', config.employer.ruc);
  setInlineStringCell(sheetDoc, row8, 'G8', config.employer.domicilio);
  setInlineStringCell(sheetDoc, row8, 'K8', config.employer.actividadEconomica);
  setInlineStringCell(sheetDoc, row8, 'M8', inspection.numTrabajadores || '-');

  const row10 = findOrCreateRow(sheetDoc, sheetData, 10);
  setInlineStringCell(sheetDoc, row10, 'B10', formatDateEs(inspection.fecha));
  setInlineStringCell(sheetDoc, row10, 'D10', inspection.areaInspeccionada);
  setInlineStringCell(sheetDoc, row10, 'G10', inspection.responsableArea);
  setInlineStringCell(sheetDoc, row10, 'J10', inspection.responsableInspeccion);
  setInlineStringCell(sheetDoc, row10, 'M10', inspection.hora);

  const row12 = findOrCreateRow(sheetDoc, sheetData, 12);
  setInlineStringCell(sheetDoc, row12, 'B12', config.employer.objetivoInspeccion);

  // 3b. Preparar estilo verde en xl/styles.xml si hay observaciones con estado "Cerrado"
  let closedStyleId: string | null = null;
  if (inspection.observaciones.some((o) => o.estado === 'Cerrado')) {
    const stylesFile = zip.file('xl/styles.xml');
    if (stylesFile) {
      const stylesXml = await stylesFile.async('string');
      const stylesDoc = parser.parseFromString(stylesXml, 'application/xml');
      const fillsEl = stylesDoc.getElementsByTagNameNS(NS_MAIN, 'fills')[0];
      const cellXfsEl = stylesDoc.getElementsByTagNameNS(NS_MAIN, 'cellXfs')[0];
      if (fillsEl && cellXfsEl) {
        const fillList = Array.from(fillsEl.getElementsByTagNameNS(NS_MAIN, 'fill'));
        const newFillId = fillList.length;
        const fillEl = stylesDoc.createElementNS(NS_MAIN, 'fill');
        const patEl = stylesDoc.createElementNS(NS_MAIN, 'patternFill');
        patEl.setAttribute('patternType', 'solid');
        const fgEl = stylesDoc.createElementNS(NS_MAIN, 'fgColor');
        fgEl.setAttribute('rgb', 'FF00B050');
        patEl.appendChild(fgEl);
        fillEl.appendChild(patEl);
        fillsEl.appendChild(fillEl);
        fillsEl.setAttribute('count', String(newFillId + 1));

        const xfList = Array.from(cellXfsEl.getElementsByTagNameNS(NS_MAIN, 'xf'));
        const baseXf = xfList[28] || xfList[0];
        if (baseXf) {
          const newXf = baseXf.cloneNode(true) as Element;
          newXf.setAttribute('fillId', String(newFillId));
          newXf.setAttribute('applyFill', '1');
          const newXfIdx = xfList.length;
          cellXfsEl.appendChild(newXf);
          cellXfsEl.setAttribute('count', String(newXfIdx + 1));
          closedStyleId = String(newXfIdx);
          zip.file('xl/styles.xml', serializer.serializeToString(stylesDoc));
        }
      }
    }
  }

  // 4. Escribir observaciones (filas 15 .. 14 + obsRowsTotal)
  for (let i = 0; i < obsRowsTotal; i++) {
    const r = 15 + i;
    const rowEl = findOrCreateRow(sheetDoc, sheetData, r);
    const obs = inspection.observaciones[i];
    if (obs) {
      setInlineStringCell(sheetDoc, rowEl, `B${r}`, formatDateEs(obs.fecha));
      setInlineStringCell(sheetDoc, rowEl, `C${r}`, obs.empresa);
      setInlineStringCell(sheetDoc, rowEl, `D${r}`, obs.lugarEspecifico);
      setInlineStringCell(sheetDoc, rowEl, `E${r}`, obs.descripcion);
      setInlineStringCell(sheetDoc, rowEl, `G${r}`, obs.tipo);
      setInlineStringCell(sheetDoc, rowEl, `H${r}`, obs.riesgoAsociado);
      setInlineStringCell(sheetDoc, rowEl, `I${r}`, obs.accionCorrectiva);
      setInlineStringCell(sheetDoc, rowEl, `J${r}`, formatDateEs(obs.plazoCierre));
      setInlineStringCell(sheetDoc, rowEl, `K${r}`, obs.responsable);
      setInlineStringCell(sheetDoc, rowEl, `L${r}`, obs.estado || 'Abierto');
      if (obs.estado === 'Cerrado' && closedStyleId) {
        const lCell = Array.from(rowEl.getElementsByTagNameNS(NS_MAIN, 'c')).find(
          (c) => c.getAttribute('r') === `L${r}`
        );
        if (lCell) lCell.setAttribute('s', closedStyleId);
      }
    } else {
      for (const col of ['B', 'C', 'D', 'E', 'G', 'H', 'I', 'J', 'K']) {
        setInlineStringCell(sheetDoc, rowEl, `${col}${r}`, '');
      }
      setInlineStringCell(sheetDoc, rowEl, `L${r}`, 'Abierto');
    }
  }

  // 5. Escribir participantes (2 bloques: izq cols C/F, der cols J/L)
  for (let i = 0; i < participantRowsNeeded * 2; i++) {
    const p = inspection.participantes[i];
    const isLeft = i < participantRowsNeeded;
    const rowOffset = isLeft ? i : i - participantRowsNeeded;
    const r = partStartRow + rowOffset;
    const rowEl = findOrCreateRow(sheetDoc, sheetData, r);

    if (isLeft) {
      setInlineStringCell(sheetDoc, rowEl, `C${r}`, p?.nombres || '');
      setInlineStringCell(sheetDoc, rowEl, `F${r}`, p?.cargo || '');
    } else {
      setInlineStringCell(sheetDoc, rowEl, `J${r}`, p?.nombres || '');
      setInlineStringCell(sheetDoc, rowEl, `L${r}`, p?.cargo || '');
    }
  }

  // 6. Actualizar rango de validación de Lugar Específico (x14:dataValidation sqref)
  const lastObsRow = 14 + obsRowsTotal;
  let updatedSheet1Xml = serializer.serializeToString(sheetDoc);
  updatedSheet1Xml = updatedSheet1Xml.replace(
    /<xm:sqref>D15:D\d+<\/xm:sqref>/,
    `<xm:sqref>D15:D${lastObsRow}</xm:sqref>`
  );
  zip.file('xl/worksheets/sheet1.xml', updatedSheet1Xml);

  // 7. Actualizar Print_Area y _FilterDatabase en xl/workbook.xml
  const wbXml = await zip.file('xl/workbook.xml')!.async('string');
  const wbDoc = parser.parseFromString(wbXml, 'application/xml');
  const definedNames = Array.from(wbDoc.getElementsByTagNameNS(NS_MAIN, 'definedName'));
  for (const dn of definedNames) {
    const name = dn.getAttribute('name');
    if (name === '_xlnm.Print_Area') {
      dn.textContent = `'Reg. Inspección'!$B$1:$O$${lastParticipantRow}`;
    } else if (name === '_xlnm._FilterDatabase') {
      dn.textContent = `'Reg. Inspección'!$B$14:$O$${lastObsRow}`;
    }
  }
  zip.file('xl/workbook.xml', serializer.serializeToString(wbDoc));

  // 8. Incrustar fotos (y firmas en Etapa 3) en drawing1.xml
  const drawingXml = await zip.file('xl/drawings/drawing1.xml')!.async('string');
  const drawingDoc = parser.parseFromString(drawingXml, 'application/xml');
  const drawingRelsXml = await zip.file('xl/drawings/_rels/drawing1.xml.rels')!.async('string');
  const drawingRelsDoc = parser.parseFromString(drawingRelsXml, 'application/xml');
  const ctXml = await zip.file('[Content_Types].xml')!.async('string');
  const ctDoc = parser.parseFromString(ctXml, 'application/xml');

  ensureContentTypeExtension(ctDoc, 'jpg', 'image/jpeg');
  ensureContentTypeExtension(ctDoc, 'jpeg', 'image/jpeg');
  ensureContentTypeExtension(ctDoc, 'png', 'image/png');

  // Desplazar anclas existentes desde fila 17 (0-indexed = fila 18 Excel) si deltaObs !== 0
  if (deltaObs !== 0) {
    const rowNodes = Array.from(drawingDoc.getElementsByTagNameNS(NS_XDR, 'row'));
    for (const rn of rowNodes) {
      const rVal = Number(rn.textContent);
      if (!Number.isNaN(rVal) && rVal >= 17) {
        rn.textContent = String(rVal + deltaObs);
      }
    }
  }

  // Calcular siguiente rId y shapeId
  const existingRels = Array.from(drawingRelsDoc.getElementsByTagNameNS(NS_RELS, 'Relationship'));
  let maxRidNum = existingRels.reduce((max, rel) => {
    const m = /^rId(\d+)$/.exec(rel.getAttribute('Id') || '');
    return m ? Math.max(max, Number(m[1])) : max;
  }, 1);

  let shapeId = 100;

  const appendImage = (
    img: StoredImage,
    fileBase: string,
    col0: number,
    row0: number,
    boxW: number,
    boxH: number
  ) => {
    const ext = img.mimeType === 'image/png' ? 'png' : 'jpg';
    const mediaName = `${fileBase}.${ext}`;
    zip.file(`xl/media/${mediaName}`, dataUrlToUint8Array(img.dataUrl));

    maxRidNum++;
    const rId = `rId${maxRidNum}`;
    const rel = drawingRelsDoc.createElementNS(NS_RELS, 'Relationship');
    rel.setAttribute('Id', rId);
    rel.setAttribute(
      'Type',
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'
    );
    rel.setAttribute('Target', `../media/${mediaName}`);
    drawingRelsDoc.documentElement.appendChild(rel);

    shapeId++;
    addOneCellImageAnchor(drawingDoc, rId, shapeId, mediaName, col0, row0, boxW, boxH, img);
  };

  // Fotos de observaciones: Col M (0-indexed 12, ~420x208px) y Cols N:O (0-indexed 13, ~388x208px)
  inspection.observaciones.forEach((obs, idx) => {
    const row0 = 14 + idx; // Excel fila 15 = 0-indexed 14
    const imgAntes = obs.fotoMarcada || obs.fotoAntes;
    if (imgAntes) {
      appendImage(imgAntes, `obs_${idx + 1}_antes`, 12, row0, 420, 205);
    }
    if (obs.fotoDespues) {
      appendImage(obs.fotoDespues, `obs_${idx + 1}_despues`, 13, row0, 385, 205);
    }
  });

  // Firmas de participantes (si existen): Col G (0-indexed 6) o Col N (0-indexed 13)
  inspection.participantes.forEach((p, idx) => {
    if (!p.firma) return;
    const isLeft = idx < participantRowsNeeded;
    const rowOffset = isLeft ? idx : idx - participantRowsNeeded;
    const row0 = partStartRow - 1 + rowOffset;
    const col0 = isLeft ? 6 : 13;
    appendImage(p.firma, `firma_${idx + 1}`, col0, row0, 220, 24);
  });

  zip.file('xl/drawings/drawing1.xml', serializer.serializeToString(drawingDoc));
  zip.file('xl/drawings/_rels/drawing1.xml.rels', serializer.serializeToString(drawingRelsDoc));
  zip.file('[Content_Types].xml', serializer.serializeToString(ctDoc));

  const outBlob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.ms-excel.sheet.macroEnabled.12',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const safeCamp = (inspection.campamento || inspection.areaInspeccionada || 'CerroLindo')
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
  const cleanSuffix = filenameSuffix
    ? `_${filenameSuffix.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, '')}`
    : '';
  const filename = `Inspeccion_${safeCamp}_${inspection.fecha || 'sin_fecha'}${cleanSuffix}.xlsm`;

  return { blob: outBlob, filename };
}
