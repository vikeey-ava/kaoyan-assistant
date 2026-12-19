package study;

import java.util.*;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@SpringBootApplication
@RestController
public class Analytics {
    public static void main(String[] args) {
        SpringApplication.run(Analytics.class, args);
    }

    public record Attempt(String topic, boolean correct) {}
    public record Metric(String topic, int count, int accuracy) {}

    @PostMapping("/topics")
    public List<Metric> summarize(@RequestBody List<Attempt> answers) {
        if (answers.size() > 450) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        Map<String, IntSummaryStatistics> groups = new TreeMap<>();
        for (Attempt answer : answers) {
            if (answer == null || answer.topic() == null || answer.topic().length() > 60)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            groups.computeIfAbsent(answer.topic(), k -> new IntSummaryStatistics())
                  .accept(answer.correct() ? 100 : 0);
        }
        return groups.entrySet().stream()
            .map(e -> new Metric(e.getKey(), (int)e.getValue().getCount(),
                                 (int)Math.round(e.getValue().getAverage())))
            .sorted(Comparator.comparingInt(Metric::accuracy)).toList();
    }
}
