package com.iflytek.skillhub.search.postgres;

import com.iflytek.skillhub.search.SearchTextTokenizer;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Expand whole terms, not substrings. Only validated words enter the bound tsquery. */
@Component
final class DiscoveryTerms {
    private static final Set<String> FILLER = Set.of(
            "please","i","we","my","me","our","need","want","help","can","you","could","would",
            "a","an","the","to","of","for","from","with","in","and","into","find","skill","that",
            "请","帮","我","我们","需要","想","要","想要","一个","可以","能","帮忙","找","个","把","将",
            "从","中","的","和","用","来","一下","技能");
    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{N}_]{1,100}");
    private static final Pattern REQUEST = Pattern.compile("^(?:麻烦|请问|请|帮我|我想要|我想|我需要|我要|我们需要|我们想|能否|可否|帮忙)+");
    private final Map<String, List<String>> aliases = new HashMap<>();
    private final SearchTextTokenizer tokenizer;

    DiscoveryTerms(SearchTextTokenizer tokenizer, @Value("${skillhub.search.aliases:}") String extra) {
        this.tokenizer = tokenizer;
        add("发票,invoice,invoices;表格,spreadsheet,spreadsheets;纪要,minutes;金额,amount,amounts;币种,currency,currencies");
        add("提取,抽取,extract,extracts,extracted,extracting,extraction,extractor;"
                + "转写,转录,transcribe,transcribes,transcribed,transcribing,transcription;"
                + "翻译,translate,translated,translating,translation,translator;"
                + "汇总,总结,摘要,summarize,summarizing,summarise,summary,summaries;"
                + "转换,转成,convert,converted,converting,conversion,converter;"
                + "生成,generate,generating,generated,generation,generator;"
                + "校验,验证,validate,validating,validation,validator;"
                + "分析,analyze,analyse,analysis,analyzer");
        if (!extra.isBlank()) add(extra);
    }

    private void add(String groups) {
        for (String group : groups.toLowerCase(Locale.ROOT).split(";")) {
            List<String> words = Arrays.stream(group.split(",")).map(String::strip).distinct().toList();
            if (words.size() < 2 || words.size() > 8 || words.stream().anyMatch(w -> !WORD.matcher(w).matches())) {
                throw new IllegalArgumentException("Invalid skillhub.search.aliases group");
            }
            words.forEach(word -> aliases.put(word, words));
        }
    }

    record Plan(String tsQuery, List<String> evidence, boolean description) {}

    Plan plan(String input, boolean automatic) {
        String cleaned = automatic ? REQUEST.matcher(input).replaceFirst("") : input;
        List<String> tokens = tokenizer.tokenizeForQuery(cleaned).stream()
                .filter(t -> WORD.matcher(t).matches()).toList();
        List<String> selected = tokens.stream().filter(t -> !automatic || !FILLER.contains(t)).toList();
        if (selected.isEmpty()) selected = tokens;
        List<String> clauses = new ArrayList<>();
        Set<String> evidence = new LinkedHashSet<>();
        for (String word : selected.stream().limit(8).toList()) {
            List<String> variants = automatic ? aliases.getOrDefault(word, List.of(word)) : List.of(word);
            evidence.addAll(variants);
            clauses.add("(" + String.join(" | ", variants.stream()
                    .map(w -> w.matches("[a-z][a-z0-9_]*") ? w + ":*" : w).toList()) + ")");
        }
        boolean description = !input.startsWith("@") && !input.matches("[a-z0-9_.-]+")
                && !selected.isEmpty() && (selected.size() > 1 || !cleaned.equals(input)
                || selected.size() < tokens.size() || input.matches(".*(?:转写|翻译|整理|提取|生成|转成|汇总|转换).*"));
        return new Plan(String.join(" & ", clauses), List.copyOf(evidence), description);
    }
}
