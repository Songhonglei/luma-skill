package com.iflytek.skillhub.search.postgres;

import com.iflytek.skillhub.search.SearchTextTokenizer;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class DiscoveryTermsTest {
    private final SearchTextTokenizer tokenizer = new SearchTextTokenizer();
    private final DiscoveryTerms terms = new DiscoveryTerms(tokenizer, "报销,reimbursement;周报,weekly");

    @Test
    void preservesLiteralSearchAndOnlyExpandsAutomaticQueries() {
        assertThat(terms.plan("please find reimbursement", true).evidence()).containsExactly("报销", "reimbursement");
        assertThat(terms.plan("please find reimbursement", false).evidence()).containsExactly("please", "find", "reimbursement");
        assertThat(terms.plan("请帮我整理会议纪要", true).evidence()).doesNotContain("请", "我", "帮");
        assertThat(terms.plan("invoice", true).tsQuery()).contains("发票", "invoice:*");
        assertThat(terms.plan("invoiced", true).tsQuery()).doesNotContain("发票");
    }

    @Test
    void expandsCrossLanguageActionsOnlyInAutomaticSearch() {
        assertThat(terms.plan("提取", true).tsQuery()).contains("extract:*");
        assertThat(terms.plan("extracting", true).evidence()).contains("提取");
        assertThat(terms.plan("提取发票金额", true).tsQuery())
                .contains("extract:*", "invoice:*", "amount:*", ") & (");
        assertThat(terms.plan("提取", false).tsQuery()).isEqualTo("(提取)");
        assertThat(terms.plan("extract", false).evidence()).containsExactly("extract");
        assertThat(terms.plan("unextractable", true).evidence()).doesNotContain("提取");
        assertThat(terms.plan("汇总", true).evidence()).contains("summarize");
    }

    @Test
    void routesOnIntentAndDoesNotPassQueryOperatorsThrough() {
        assertThat(terms.plan("invoice-checker", true).description()).isFalse();
        assertThat(terms.plan("@lab/notes", true).description()).isFalse();
        assertThat(terms.plan("发票金额", true).description()).isTrue();
        assertThat(terms.plan("把录音变成文字", true).description()).isTrue();
        assertThat(terms.plan("foo | ! & '", true).tsQuery()).isEqualTo("(foo:*)");
        assertThatThrownBy(() -> new DiscoveryTerms(tokenizer, "bad,not|allowed")).isInstanceOf(IllegalArgumentException.class);
    }
}
