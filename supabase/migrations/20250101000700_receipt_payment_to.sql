-- BCA's QRIS screen labels the payee "Payment to" (value on the next line),
-- which v2 did not know. Adds it and its siblings: Transfer to, Pembayaran ke,
-- Transfer ke. Only the label list changes; the rest is as in 000600.
--
-- A merchant name OCR wraps over two lines ("Warung Nasi" / "Egaa, CILAND")
-- keeps only the first. That is enough for the payee to be learned.

create or replace function app.parse_receipt(
  p_text text,
  out amount bigint,
  out payee text,
  out occurred_on date
) language plpgsql immutable set search_path = '' as $$
declare
  v_m     text[];
  v_num   text;
  v_lines text[];
  v_val   text;
begin
  -- Amount: the largest Rp/IDR figure, so a "Total" that includes the admin
  -- fee wins over the bare nominal. Handles 1.500.000,00 and 1,500,000.00.
  for v_m in select regexp_matches(p_text, '\m(?:rp|idr)\.?\s*([0-9][0-9.,]*)', 'gi') loop
    v_num := regexp_replace(v_m[1], '[.,]+$', '');
    v_num := regexp_replace(v_num, '[.,][0-9]{2}$', '');
    v_num := regexp_replace(v_num, '[^0-9]', '', 'g');
    if length(v_num) between 1 and 15 and v_num::bigint > 0 then
      amount := greatest(amount, v_num::bigint);
    end if;
  end loop;

  -- Date: dd/mm/yyyy (Indonesian order), then "7 Okt 2026" / "07 Oct 2026".
  -- An impossible date (31/02) is skipped, not fatal.
  for v_m in select regexp_matches(p_text, '\m(\d{1,2})[/-](\d{1,2})[/-](\d{4})\M', 'g') loop
    begin
      occurred_on := make_date(v_m[3]::int, v_m[2]::int, v_m[1]::int);
      exit;
    exception when others then null;
    end;
  end loop;
  if occurred_on is null then
    for v_m in select regexp_matches(p_text, '\m(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})\M', 'gi') loop
      begin
        occurred_on := make_date(v_m[3]::int, case lower(v_m[2])
          when 'jan' then 1 when 'feb' then 2 when 'mar' then 3 when 'apr' then 4
          when 'mei' then 5 when 'may' then 5 when 'jun' then 6 when 'jul' then 7
          when 'agu' then 8 when 'agt' then 8 when 'ags' then 8 when 'aug' then 8
          when 'sep' then 9 when 'okt' then 10 when 'oct' then 10 when 'nov' then 11
          when 'des' then 12 when 'dec' then 12 end, v_m[1]::int);
        exit;
      exception when others then null;
      end;
    end loop;
  end if;

  -- Payee: the value after a recipient label, either "Penerima: NAME" on one
  -- line or the label alone with the name on the next line.
  -- ponytail: label list tuned for BCA-style receipts; add labels as other banks show up.
  v_lines := array(
    select btrim(l) from regexp_split_to_table(p_text, '\r?\n') l where btrim(l) <> '');
  for i in 1 .. coalesce(array_length(v_lines, 1), 0) loop
    v_m := regexp_match(v_lines[i],
      '^(?:nama penerima|penerima|nama tujuan|tujuan|kepada|ke|to|recipient|receiver|'
      || 'beneficiary(?: name)?|nama merchant|merchant|'
      || '(?:payment|transfer|pembayaran) (?:to|ke))\s*(?::\s*(.*))?$', 'i');
    continue when v_m is null;
    v_val := coalesce(nullif(btrim(v_m[1]), ''),
      case when v_lines[i + 1] ~ '[[:alpha:]]' then v_lines[i + 1] else v_lines[i + 2] end);
    if v_val ~ '[[:alpha:]]' then
      payee := left(v_val, 120);
      exit;
    end if;
  end loop;
end;
$$;
